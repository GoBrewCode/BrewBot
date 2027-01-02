import type { DatabaseSync } from "node:sqlite";
import type {
  SlpcApplyResult,
  SlpcApproveInput,
  SlpcChange,
  SlpcConcurrency,
  SlpcNewGoalInput,
  SlpcQueueEntry,
  SlpcTaskOutcome,
} from "@brewbot/contracts/ipc";
import { missingSlpcRoles, SLPC_LIMITS } from "@brewbot/contracts/ipc";
import { Effect } from "effect";
import { withTransaction } from "../database/sqlite-transaction";
import { attempt, boardError } from "./slpc-attempt";
import type { SlpcBoardError } from "./slpc-board-handle";
import type { SlpcGroupPort, SlpcGroupTask } from "./slpc-group-port";
import {
  COMPLETED,
  currentVerdict,
  FORMAL_RETURN,
  lastVerdict,
  missingRequirements,
  QC_DEFECT,
  QC_FAIL,
  QC_NO_VERDICT,
  QC_PASS,
  REWORK,
  REWORK_NUMBER,
  recordedAnswer,
  reworkNoteOf,
  roundOf,
  SYSTEM_ACTOR,
} from "./slpc-review";
import { allowedNextStates, defaultAssigneeRole, validateTransition } from "./slpc-rules";
import {
  SLPC_MAX_ROUNDS,
  type SlpcActivity,
  type SlpcItemDetail,
  type SlpcRole,
  type SlpcState,
  type SlpcType,
  type SlpcWorkItem,
} from "./slpc-schema";
import { type SlpcStore, SlpcStoreError } from "./slpc-store";

const PENDING_STATES: readonly SlpcState[] = ["New", "Accepted", "Active", "Blocked"];
const CLOSED_OR_REMOVED: readonly SlpcState[] = ["Closed", "Removed"];
const OPEN_TASK_STATES: readonly string[] = ["queued", "running", "waiting"];
const RESULT_CHARACTERS = 2_000;
const NOTICE_CHARACTERS = 300;
const DISPATCHED = "dispatched to agent ";
const QUEUED = "queued: ";
const QUEUE_STATES: readonly SlpcState[] = ["New", "Accepted"];

type VerdictChange = Extract<SlpcChange, { kind: "verdict" }>;

export interface SlpcWriter {
  readonly name: string;
  readonly agentId?: string;
  readonly bot: boolean;
}

function finished(state: string): state is SlpcTaskOutcome {
  return state === "completed" || state === "failed" || state === "cancelled";
}

export interface SlpcProjectRoute {
  owns(channelId: string): boolean;
  planned(channelId: string): ReadonlySet<string>;
  route(channelId: string, itemId: string): void;
  stopItem(channelId: string, itemId: string): Promise<void>;
  returnUnstarted?(channelId: string): void;
}

export interface SlpcFlowDependencies {
  readonly db: DatabaseSync;
  readonly store: SlpcStore;
  readonly port: SlpcGroupPort | null;
  readonly enabled: () => boolean;
  readonly autoAccept: (channelId: string) => boolean;
  /** The most work items that run at the same time in the channel, or null for no limit. */
  readonly runningLimit?: (channelId: string) => number | null;
  readonly changed: () => void;
  readonly onError: (error: unknown) => void;
  readonly projects?: SlpcProjectRoute;
}

interface SlpcApprovalRequest extends Omit<SlpcApproveInput, "channelId"> {
  readonly channelId: string | null;
}

interface SlpcApprovalOutcome {
  readonly itemId: number;
  readonly approved: boolean;
  readonly error: SlpcBoardError | null;
  readonly item: SlpcWorkItem | null;
}

export interface SlpcFlow {
  approveItems(input: SlpcApprovalRequest, actor: string): Effect.Effect<SlpcApprovalOutcome[], SlpcBoardError>;
  newGoal(input: SlpcNewGoalInput, actor: string, bot?: boolean): Effect.Effect<SlpcApplyResult, SlpcBoardError>;
  dropItem(itemId: number, actor: string): Effect.Effect<SlpcApplyResult, SlpcBoardError>;
  deleteItem(itemId: number): Effect.Effect<SlpcApplyResult, SlpcBoardError>;
  askForChanges(
    input: { channelId: string; text: string },
    actor: string,
    sender?: { id: string; name: string },
  ): Effect.Effect<SlpcApplyResult, SlpcBoardError>;
  verdict(change: VerdictChange, writer: SlpcWriter): Effect.Effect<SlpcApplyResult, SlpcBoardError>;
  afterWrite(before: SlpcWorkItem, after: SlpcWorkItem, writer: SlpcWriter): Effect.Effect<void>;
  /** Approves the item without a person when its channel has auto accept on. */
  acceptWaiting(itemId: number | null, explicit?: boolean): Effect.Effect<void>;
  /** The running work items of the channel, its limit, and the approved items that wait for a free place. */
  concurrency(channelId: string): Effect.Effect<SlpcConcurrency, SlpcBoardError>;
  /** The same read as concurrency(), synchronous, for the factory summary. */
  concurrencySnapshot(channelId: string): SlpcConcurrency;
  reconcile(channelId: string, switchedOn?: boolean): Effect.Effect<void>;
  reconcileAll(): Effect.Effect<void>;
}

function pathTo(type: SlpcType, from: SlpcState, to: SlpcState): SlpcState[] | null {
  if (from === to) return [];
  const before = new Map<SlpcState, SlpcState>();
  const queue: SlpcState[] = [from];
  for (let index = 0; index < queue.length; index += 1) {
    const state = queue[index];
    if (state === undefined) break;
    for (const next of allowedNextStates(type, state)) {
      if (next === from || before.has(next)) continue;
      before.set(next, state);
      if (next === to) {
        const steps: SlpcState[] = [];
        let cursor: SlpcState | undefined = to;
        while (cursor !== undefined && cursor !== from) {
          steps.unshift(cursor);
          cursor = before.get(cursor);
        }
        return steps;
      }
      queue.push(next);
    }
  }
  return null;
}

function itemNumbers(ids: readonly number[]): string {
  return ids.map((id) => `#${id}`).join(", ");
}

function taskName(item: SlpcWorkItem): string {
  return `#${item.id} ${item.title}`;
}

function itemInstruction(item: SlpcWorkItem, goalTitle: string | null): string {
  return [
    `Work item #${item.id} (${item.type}): ${item.title}`,
    item.description ? `Description: ${item.description}` : null,
    item.acceptanceCriteria ? `Acceptance criteria:\n${item.acceptanceCriteria}` : null,
    goalTitle === null ? null : `Goal: ${goalTitle}`,
    "Finish with the result and the evidence for each acceptance criterion.",
  ]
    .filter((line): line is string => line !== null)
    .join("\n");
}

function goalInstruction(
  goal: SlpcWorkItem,
  members: readonly { agentId: string; name: string; role: SlpcRole | null }[],
): string {
  const lines = members.map((member) => `- ${member.name} (agent ${member.agentId}, role ${member.role ?? "none"})`);
  return [
    `Goal #${goal.id}: ${goal.title}`,
    goal.description ? `Description: ${goal.description}` : null,
    `Split this goal into work items with slpc_create (parentId ${goal.id}). Give each item a title, acceptance criteria and an assignee from the members below. New items wait for approval in the app; do not start them yourself.`,
    "Members:",
    ...lines,
  ]
    .filter((line): line is string => line !== null)
    .join("\n");
}

function qcInstruction(item: SlpcWorkItem, latest: string | null): string {
  return [
    itemInstruction(item, null),
    latest === null ? null : `Result: ${latest.slice(COMPLETED.length)}`,
    `Check the result against the acceptance criteria, and run the checks yourself. Give your verdict with slpc_verdict on item #${item.id}: result pass or fail, and the evidence for each requirement ID.`,
  ]
    .filter((line): line is string => line !== null)
    .join("\n");
}

function leadInstruction(item: SlpcWorkItem, qcEvidence: string): string {
  return [
    `Work item #${item.id} (${item.type}): ${item.title}`,
    `QC passed it: ${qcEvidence}`,
    `Check the evidence for each acceptance criterion. To close the item, call slpc_transition on item #${item.id} with state Closed. To send it back, record a correction with slpc_intervention on item #${item.id}, then call slpc_transition with state Active.`,
  ].join("\n");
}

function reworkInstruction(
  item: SlpcWorkItem,
  goalTitle: string | null,
  round: number,
  reason: string,
  corrections: readonly string[],
): string {
  return [
    itemInstruction(item, goalTitle),
    `Rework round ${round} of ${SLPC_MAX_ROUNDS}: ${reason}`,
    ...corrections.map((text) => `Correction: ${text}`),
  ].join("\n");
}

function needsPersonLine(itemId: number): string {
  return `If only a person can give what you need, do not wait and do not guess: call slpc_intervention with type escalation on item #${itemId} and write the question in it. The app stops the item and tags the person.`;
}

function asksPerson(activity: readonly SlpcActivity[]): boolean {
  const started = activity.findLastIndex((entry) => entry.detail.startsWith(DISPATCHED));
  return activity
    .slice(started + 1)
    .some((entry) => entry.actor !== SYSTEM_ACTOR && entry.detail.startsWith("escalation from "));
}

function stopReason({ activity, interventions }: SlpcItemDetail): string {
  const since = activity.findLast((entry) => entry.detail.startsWith(DISPATCHED))?.createdAt ?? "";
  const escalation = interventions.findLast((entry) => entry.type === "escalation" && entry.createdAt >= since);
  const failure = activity.findLast(
    (entry) => /^(?:failed|cancelled): /u.test(entry.detail) && entry.createdAt >= since,
  );
  return escalation?.description ?? failure?.detail ?? "";
}

function shortText(text: string): string {
  const characters = Array.from(text.replace(/\s+/gu, " ").trim());
  return characters.length <= NOTICE_CHARACTERS
    ? characters.join("")
    : `${characters
        .slice(0, NOTICE_CHARACTERS - 1)
        .join("")
        .trimEnd()}…`;
}

function reasonOf(activity: readonly SlpcActivity[]): string {
  const note = activity.filter((entry) => entry.actor === SYSTEM_ACTOR && entry.detail.startsWith(REWORK)).at(-1);
  return note === undefined ? "" : note.detail.slice(note.detail.indexOf(": ") + 2);
}

function correctionsOf(detail: SlpcItemDetail): string[] {
  const since = detail.activity.filter((entry) => entry.newState === "Resolved").at(-1)?.createdAt ?? "";
  return detail.interventions
    .filter((entry) => entry.type === "correction" && entry.createdAt >= since)
    .map((entry) => entry.description);
}

function truncate(text: string): string {
  return Array.from(text).slice(0, RESULT_CHARACTERS).join("");
}

const DEFECT_TITLE_CHARACTERS = 180;
const MACHINE_PATH = /(?:\/Users\/|\/home\/|\/private\/|\/tmp\/)[^\s"”')]+/gu;

function defectTitle(itemId: number, evidence: string): string {
  const lines = evidence.split("\n").map((line) => line.trim());
  const failing = lines.find((line) =>
    /^(?:[-*]\s*)?(?:\*\*)?R-[A-Z0-9]+(?:-[A-Z0-9]+)*-\d+\s*:?\s*(?:\*\*)?\s*(?:FAIL|not verified)\b/iu.test(line),
  );
  const chosen = failing ?? lines[0] ?? "";
  const body = chosen
    .replace(/^[-*]\s*/u, "")
    .replace(/^\*+/u, "")
    .replace(/^R-[A-Z0-9]+(?:-[A-Z0-9]+)*-\d+\s*:?\s*/iu, "")
    .replace(/^(?:\*\*)?\s*(?:FAIL|not verified)\s*(?:\*\*)?\s*:?\s*/iu, "")
    .replace(/^\**/u, "")
    .replace(/^[-–—:;\s]+/u, "")
    .replace(MACHINE_PATH, "…")
    .replace(/\s+/gu, " ")
    .trim();
  const characters = Array.from(body);
  if (characters.length <= DEFECT_TITLE_CHARACTERS) return `QC of #${itemId}: ${body || "QC failed"}`;
  const head = characters.slice(0, DEFECT_TITLE_CHARACTERS).join("");
  const sentence = head.match(/^[\s\S]*?[.!?](?=\s|$)/u)?.[0];
  const clause = head.match(/^[\s\S]*?[;,](?=\s|$)/u)?.[0];
  const cut = sentence ?? clause ?? head.slice(0, DEFECT_TITLE_CHARACTERS - 1).replace(/\s+\S*$/u, "");
  const summary = cut
    .replace(/^[-–—:;\s]+/u, "")
    .replace(/[-–—:;\s]+$/u, "")
    .trimEnd();
  return `QC of #${itemId}: ${summary}…`;
}

export function createSlpcFlow(deps: SlpcFlowDependencies): SlpcFlow {
  const { store, port } = deps;
  const inFlight = new Set<number>();

  const read = (id: number) => store.getItem(id)?.item ?? null;

  const memberFor = (channelId: string, role: SlpcRole): string | null => {
    const members = port?.group(channelId)?.members.map((member) => member.agentId) ?? null;
    const holders = store
      .roles(channelId)
      .filter((entry) => entry.role === role && (members === null || members.includes(entry.agentId)))
      .map((entry) => entry.agentId);
    const working = store.groupItems(channelId).filter((item) => item.approvedAt !== null && item.state !== "Resolved");
    const load = (agentId: string) => working.filter((item) => item.assigneeAgentId === agentId).length;
    return holders.sort((left, right) => load(left) - load(right))[0] ?? null;
  };

  const reviewersOf = (item: SlpcWorkItem): string[] => {
    const channelId = item.channelId ?? "";
    const members = port?.group(channelId)?.members ?? [];
    return store
      .roles(channelId)
      .filter((entry) => entry.role === "qc" && entry.agentId !== item.assigneeAgentId)
      .map((entry) => entry.agentId)
      .filter((agentId) => members.some((member) => member.agentId === agentId));
  };

  const report = <A>(effect: Effect.Effect<A, unknown>): Effect.Effect<void> =>
    effect.pipe(
      Effect.asVoid,
      Effect.catch((error) => Effect.sync(() => deps.onError(error))),
    );

  const teamLine = (channelId: string, agentId: string): string => {
    const roles = store.roles(channelId);
    const members = (port?.group(channelId)?.members ?? []).flatMap((member) => {
      const role = roles.find((entry) => entry.agentId === member.agentId)?.role;
      return role === undefined || member.agentId === agentId ? [] : [`${member.name} (${role}, ${member.agentId})`];
    });
    return members.length === 0
      ? ""
      : `\nTeam: ${members.join("; ")}. To ask one of them, call channel_reply with its ID as recipientAgentId. The app tags the next member when you finish.`;
  };

  const post = (channelId: string, id: string, fromAgentId: string | null, text: string): Effect.Effect<void> =>
    port === null ? Effect.void : report(port.note(channelId, { id, fromAgentId, text }));

  const announce = (itemId: number): Effect.Effect<void> =>
    Effect.gen(function* () {
      const detail = yield* attempt(() => store.getItem(itemId));
      if (detail === null || port === null || !deps.enabled()) return;
      const { item, activity } = detail;
      if (item.channelId === null || (item.approvedAt === null && !item.goal)) return;
      if (yield* attempt(() => store.isDefect(itemId))) return;
      const moved = activity.filter((entry) => entry.newState === item.state).at(-1);
      const person = port.personName();
      if (moved === undefined || moved.actor === person) return;
      const name = `${item.goal ? "Goal " : ""}${taskName(item)}`;
      const text =
        item.state === "Closed" || (item.goal && item.state === "Resolved")
          ? `@${person} ${name} is done.`
          : item.state === "Blocked"
            ? `@${person} ${name} is blocked and needs you. ${shortText(stopReason(detail))}`.trimEnd() +
              " Answer in this chat, and the work goes on."
            : null;
      if (text !== null) yield* post(item.channelId, `slpc-note:${item.id}:${moved.id}`, null, text);
    }).pipe(report);

  const legacyTitle = (bug: SlpcWorkItem): string =>
    Array.from(`QC of #${bug.parentId ?? bug.id}: ${(bug.description.trim().split("\n")[0] ?? "").trim()}`)
      .slice(0, 200)
      .join("");
  const retitlesOf = (channelId: string): Effect.Effect<void> =>
    Effect.gen(function* () {
      for (const bug of yield* attempt(() => store.qcDefects(channelId))) {
        const expected = defectTitle(bug.parentId ?? bug.id, bug.description);
        if (bug.title === expected) continue;
        if (bug.title !== legacyTitle(bug)) continue;
        yield* attempt(() => store.retitleDefect(bug.id, expected, SYSTEM_ACTOR));
        deps.changed();
      }
    }).pipe(report);

  const recordDefect = (item: SlpcWorkItem, evidence: string, reporter: string): SlpcWorkItem => {
    const open = store.defectOf(item.id);
    if (open !== null) {
      store.note(open.id, reporter, "review", evidence);
      return open;
    }
    const bug = store.create(
      {
        type: "Bug",
        title: defectTitle(item.id, evidence),
        description: evidence,
        parentId: item.id,
        priority: item.priority,
      },
      reporter,
    );
    if (item.assigneeAgentId !== null) store.assign(bug.id, { agentId: item.assigneeAgentId }, SYSTEM_ACTOR);
    store.note(bug.id, SYSTEM_ACTOR, "updated", QC_DEFECT);
    store.addIntervention(
      { workItemId: bug.id, type: "approval", source: "agent", description: `Part of the approved item #${item.id}` },
      SYSTEM_ACTOR,
    );
    return bug;
  };

  const syncDefect = (itemId: number): void => {
    const bug = store.defectOf(itemId);
    const detail = bug === null ? null : store.getItem(itemId);
    if (bug === null || detail === null) return;
    const { state } = detail.item;
    const passed = state === "Resolved" && currentVerdict(detail.activity)?.result === "pass";
    const target: SlpcState = passed ? "Closed" : state === "New" || state === "Accepted" ? "Active" : state;
    for (const step of pathTo(bug.type, bug.state, target) ?? []) store.transition(bug.id, step, SYSTEM_ACTOR);
  };

  const failDispatch = (itemId: number, reason: string): Effect.Effect<void> =>
    Effect.gen(function* () {
      const detail = `dispatch failed: ${reason}`;
      const noted = yield* attempt(() => {
        if (store.lastActivityDetail(itemId) === detail) return false;
        store.note(itemId, SYSTEM_ACTOR, "updated", detail);
        return true;
      }).pipe(Effect.catch(() => Effect.succeed(false)));
      if (noted) deps.changed();
    });

  /** An approved work item that has not started yet. It waits in the queue while its channel is full. */
  const queueable = (item: SlpcWorkItem): boolean =>
    !item.goal && item.approvedAt !== null && item.rootTaskId === null && QUEUE_STATES.includes(item.state);

  /** Work items that run now: an open task, or a start that is in progress. */
  const runningCount = (items: readonly SlpcWorkItem[], channelId: string): number =>
    items.filter((item) =>
      item.rootTaskId === null
        ? inFlight.has(item.id)
        : item.state === "Active" && OPEN_TASK_STATES.includes(port?.task(channelId, item.rootTaskId)?.state ?? ""),
    ).length;

  const concurrencyOf = (channelId: string): SlpcConcurrency => {
    const items = store.groupItems(channelId);
    const limit = deps.runningLimit?.(channelId) ?? null;
    const running = runningCount(items, channelId);
    const waiting = items
      .filter((item) => queueable(item) && !inFlight.has(item.id))
      .sort((a, b) => (a.approvedAt ?? "").localeCompare(b.approvedAt ?? "") || a.id - b.id);
    const free = limit === null ? waiting.length : Math.max(0, limit - running);
    const queue: SlpcQueueEntry[] = waiting.slice(free).map((item, index) => ({
      itemId: item.id,
      position: index + 1,
      queuedAt: item.approvedAt ?? item.updatedAt,
      reason: "runningLimit",
    }));
    return { running, limit, queue };
  };

  /** Records once that the item waits for a free place, so the board can show why it did not start. */
  const noteQueued = (itemId: number, running: number, limit: number): Effect.Effect<void> =>
    Effect.gen(function* () {
      const detail = `${QUEUED}the running limit is reached (${running} of ${limit})`;
      const noted = yield* attempt(() => {
        if (store.lastActivityDetail(itemId)?.startsWith(QUEUED)) return false;
        store.note(itemId, SYSTEM_ACTOR, "updated", detail);
        return true;
      }).pipe(Effect.catch(() => Effect.succeed(false)));
      if (noted) deps.changed();
    });

  const dispatch = (itemId: number): Effect.Effect<void> =>
    Effect.gen(function* () {
      if (!deps.enabled()) return;
      const detail = yield* attempt(() => store.getItem(itemId));
      const item = detail?.item ?? null;
      const projects = deps.projects;
      if (item !== null && item.channelId !== null && projects?.owns(item.channelId) === true) {
        projects.route(item.channelId, String(itemId));
        return;
      }
      if (port === null || inFlight.has(itemId)) return;
      if (detail === null || item === null || item.channelId === null || item.rootTaskId !== null) return;
      if (item.approvedAt === null || CLOSED_OR_REMOVED.includes(item.state)) return;
      if (yield* attempt(() => store.isDefect(item.id))) return;
      const group = port.group(item.channelId);
      if (group === null || group.archived) return;
      const steps = pathTo(item.type, item.state, "Active");
      if (steps === null) return;
      const assignee = item.assigneeAgentId;
      if (assignee === null || !group.members.some((member) => member.agentId === assignee)) {
        yield* failDispatch(item.id, boardError("error.slpc.assignee").message);
        return;
      }
      if (queueable(item)) {
        const state = yield* attempt(() => concurrencyOf(item.channelId ?? ""));
        if (state.queue.some((entry) => entry.itemId === item.id)) {
          yield* noteQueued(item.id, state.running, state.limit ?? 0);
          return;
        }
      }
      const roles = yield* attempt(() => store.roles(item.channelId ?? ""));
      const goalParent = item.parentId === null ? null : yield* attempt(() => read(item.parentId ?? 0));
      const goalTitle = goalParent?.goal ? goalParent.title : null;
      const round = roundOf(detail.activity);
      const reworkNote = reworkNoteOf(detail.activity);
      const reapproved =
        reworkNote !== undefined && item.approvedAt > reworkNote.createdAt ? `:${item.approvedAt}` : "";
      const reworkOperation =
        reworkNote === undefined || item.goal ? null : `slpc-rework:${item.id}:${reworkNote.id}${reapproved}`;
      const text = item.goal
        ? goalInstruction(
            item,
            group.members.map((member) => ({
              ...member,
              role: roles.find((entry) => entry.agentId === member.agentId)?.role ?? null,
            })),
          )
        : reworkOperation !== null
          ? reworkInstruction(item, goalTitle, round, reasonOf(detail.activity), correctionsOf(detail))
          : itemInstruction(item, goalTitle);
      const operationId = reworkOperation ?? `slpc-dispatch:${item.id}:${item.approvedAt}`;
      inFlight.add(itemId);
      try {
        const failure = yield* port
          .open(item.channelId, {
            operationId,
            requestMessageId: operationId,
            name: taskName(item),
            text: item.goal ? text : `${text}${teamLine(item.channelId, assignee)}\n${needsPersonLine(item.id)}`,
            recipientAgentId: assignee,
          })
          .pipe(
            Effect.as(null),
            Effect.catch((cause) => Effect.succeed(cause instanceof Error ? cause.message : String(cause))),
          );
        if (failure !== null) {
          yield* failDispatch(item.id, failure);
          return;
        }
        const task = port.taskForRequest(item.channelId, operationId);
        if (task === null) {
          yield* failDispatch(item.id, "the group did not open a task");
          return;
        }
        const linked = yield* attempt(() =>
          withTransaction(deps.db, () => {
            const latest = read(item.id);
            if (
              latest === null ||
              latest.approvedAt !== item.approvedAt ||
              latest.state !== item.state ||
              latest.rootTaskId !== null
            ) {
              return false;
            }
            store.setDispatch(item.id, task.id, null);
            for (const step of steps) store.transition(item.id, step, SYSTEM_ACTOR);
            store.note(item.id, SYSTEM_ACTOR, "assigned", `${DISPATCHED}${assignee}`);
            return true;
          }),
        );
        if (!linked) yield* cancelTask(item.channelId, task.id);
        deps.changed();
      } finally {
        inFlight.delete(itemId);
      }
    }).pipe(report);

  const startRework = (itemId: number, reason: string, bot: boolean): void => {
    const round = roundOf(store.getItem(itemId)?.activity ?? []);
    const next = !bot && round >= SLPC_MAX_ROUNDS ? 1 : round + 1;
    store.setDispatch(itemId, null, null);
    store.setQcTask(itemId, null);
    store.note(itemId, SYSTEM_ACTOR, "updated", `${REWORK}${next}: ${reason}`);
  };

  const block = (itemId: number): void => {
    const current = read(itemId);
    if (current === null) return;
    for (const step of pathTo(current.type, current.state, "Blocked") ?? []) {
      store.transition(itemId, step, SYSTEM_ACTOR);
    }
  };

  const escalate = (itemId: number, description: string): void => {
    store.addIntervention({ workItemId: itemId, type: "escalation", source: "agent", description }, SYSTEM_ACTOR);
    block(itemId);
  };

  // A result that names no requirement ID comes back for form only: the rework note repeats the
  // current round number, so it burns none of the SLPC_MAX_ROUNDS content rounds (R-RWK-01). To
  // stop a bot that forgets the IDs forever, three returns in a row escalate to Blocked. Only a
  // system event starts the count over: a result with every ID (Resolved), a content rework round,
  // or a person reopening the item (a same-round rework note). Notes, corrections and moves that a
  // member writes do not, so a bot cannot reset the limit by writing on the item (R-RWK-01).
  const FORMAL_RETURN_LIMIT = 3;
  const formalReturnsInARow = (itemId: number) => {
    const activity = store.getItem(itemId)?.activity ?? [];
    let count = 0;
    for (let index = activity.length - 1; index >= 0; index -= 1) {
      const entry = activity[index];
      if (entry === undefined) break;
      if (entry.actor !== SYSTEM_ACTOR) continue; // a member's note or move: the count goes on
      if (entry.detail.replace(REWORK_NUMBER, "").startsWith(FORMAL_RETURN)) {
        count += 1;
        continue;
      }
      if (entry.detail.startsWith(REWORK)) break; // a content round or a reopening: the count starts over
      if (entry.newState !== null && entry.newState !== "Active" && entry.newState !== "Blocked") break;
    }
    return count;
  };
  // The last stop was a form stop (only a stop can follow the limit): reopening it keeps the round
  // (R-RWK-01). A person's move back to Active is not a system event, so the count still shows it.
  const formStopped = (itemId: number): boolean => formalReturnsInARow(itemId) >= FORMAL_RETURN_LIMIT;
  const continueAfterFormStop = (itemId: number, reason: string): void => {
    const round = roundOf(store.getItem(itemId)?.activity ?? []);
    store.setDispatch(itemId, null, null);
    store.setQcTask(itemId, null);
    store.note(itemId, SYSTEM_ACTOR, "updated", `${REWORK}${round}: ${reason}`);
  };
  const noteFormalReturn = (itemId: number, missing: readonly string[]): boolean => {
    const current = read(itemId);
    if (current === null) return false;
    if (formalReturnsInARow(itemId) >= FORMAL_RETURN_LIMIT) {
      escalate(
        itemId,
        `Stopped after ${FORMAL_RETURN_LIMIT} results in a row without the requirement codes ${missing.join(", ")}. This is a form stop, not a content failure: no rework round was used. Name the codes in the result and send it again.`,
      );
      return false; // the item waits for a person: no rework task opens
    }
    const round = roundOf(store.getItem(itemId)?.activity ?? []);
    const steps = pathTo(current.type, current.state, "Active");
    if (steps === null) return false;
    for (const step of steps) store.transition(itemId, step, SYSTEM_ACTOR);
    store.setDispatch(itemId, null, null);
    store.setQcTask(itemId, null);
    store.note(
      itemId,
      SYSTEM_ACTOR,
      "updated",
      `${REWORK}${round}: ${FORMAL_RETURN}name ${missing.join(", ")} in the result and send it again.`,
    );
    return true;
  };

  const moveIfAllowed = (id: number, to: SlpcState): void => {
    const current = read(id);
    if (current === null) return;
    if (validateTransition(current.type, current.state, to).ok) store.transition(id, to, SYSTEM_ACTOR);
  };

  const cancelTask = (channelId: string, taskId: string): Effect.Effect<void> => {
    if (port === null) return Effect.void;
    return Effect.gen(function* () {
      const before = port.task(channelId, taskId);
      if (before === null) return;
      if (OPEN_TASK_STATES.includes(before.state)) {
        yield* report(port.stop(channelId, taskId, `slpc-stop:${taskId}`));
      }
      const stopped = port.task(channelId, taskId);
      if (stopped !== null && (stopped.state === "paused" || stopped.state === "failed")) {
        yield* report(port.cancel(channelId, taskId, `slpc-cancel:${taskId}`));
      }
    });
  };

  const applyTaskResult = (
    channelId: string,
    item: SlpcWorkItem,
    task: SlpcGroupTask & { state: SlpcTaskOutcome },
  ): boolean => {
    if (task.state === "completed") {
      const answer = port?.answer(channelId, task.id) ?? null;
      store.note(item.id, SYSTEM_ACTOR, "updated", recordedAnswer(answer));
      store.setDispatch(item.id, task.id, task.state);
      if (item.goal || item.state === "Blocked") return false;
      if (asksPerson(store.getItem(item.id)?.activity ?? [])) {
        moveIfAllowed(item.id, "Blocked");
        return false;
      }
      const open = store.openChildren(item.id);
      if (open.length > 0) {
        store.note(item.id, SYSTEM_ACTOR, "updated", `waits for its child items: ${itemNumbers(open)}`);
        return false;
      }
      const missing = missingRequirements(item.acceptanceCriteria, answer ?? "");
      if (missing.length > 0) return noteFormalReturn(item.id, missing);
      moveIfAllowed(item.id, "Resolved");
      return false;
    }
    store.note(item.id, SYSTEM_ACTOR, "updated", truncate(`${task.state}: ${task.error ?? task.state}`));
    store.setDispatch(item.id, task.id, task.state);
    if (!item.goal) moveIfAllowed(item.id, "Blocked");
    return false;
  };

  const reviewResults = (channelId: string) =>
    Effect.gen(function* () {
      if (port === null) return;
      const items = (yield* attempt(() => store.groupItems(channelId))).filter((item) => item.rootTaskId !== null);
      if (items.length === 0) return;
      const tasks = port.tasks(channelId);
      for (const item of items) {
        const task = tasks.get(item.rootTaskId ?? "");
        if (task === undefined) continue;
        if (OPEN_TASK_STATES.includes(task.state)) {
          if (item.taskOutcome === null) continue;
          yield* attempt(() =>
            withTransaction(deps.db, () => {
              store.setDispatch(item.id, item.rootTaskId, null);
              store.note(item.id, SYSTEM_ACTOR, "assigned", `${DISPATCHED}${item.assigneeAgentId ?? "none"}`);
              if (!item.goal && (item.state === "Blocked" || item.state === "Resolved")) {
                moveIfAllowed(item.id, "Active");
              }
              if (read(item.id)?.state !== "Resolved") store.setQcTask(item.id, null);
            }),
          );
          deps.changed();
          continue;
        }
        if (!finished(task.state) || item.taskOutcome === task.state) continue;
        const outcome = { ...task, state: task.state };
        const reopen = yield* attempt(() =>
          withTransaction(deps.db, () => {
            const again = applyTaskResult(channelId, item, outcome);
            syncDefect(item.id);
            return again;
          }),
        );
        yield* item.goal ? tellGoalSplit(item.id, outcome.state) : announce(item.id);
        deps.changed();
        if (reopen) yield* dispatch(item.id);
      }
    });

  const takeAnsweredWork = (channelId: string) =>
    Effect.gen(function* () {
      if (port === null) return;
      for (const item of yield* attempt(() => store.groupItems(channelId))) {
        if (item.state !== "Blocked" || item.goal || item.approvedAt === null || item.taskOutcome === null) continue;
        if (item.assigneeAgentId === null) continue;
        const activity = yield* attempt(() => store.getItem(item.id)?.activity ?? []);
        const blockedAt = activity.findLast((entry) => entry.newState === "Blocked")?.createdAt;
        const result = blockedAt ? port.resultAfterPerson(channelId, item.assigneeAgentId, blockedAt) : null;
        if (result === null || !new RegExp(`#${item.id}(?!\\d)`, "u").test(result.text)) continue;
        if (missingRequirements(item.acceptanceCriteria, result.text).length > 0) continue;
        yield* attempt(() =>
          withTransaction(deps.db, () => {
            const afterFormStop = formStopped(item.id);
            moveIfAllowed(item.id, "Active");
            if (afterFormStop) continueAfterFormStop(item.id, "A person answered in the chat.");
            else startRework(item.id, "A person answered in the chat.", false);
            store.setDispatch(item.id, result.taskId, "completed");
            store.note(item.id, SYSTEM_ACTOR, "updated", recordedAnswer(result.text));
            moveIfAllowed(item.id, "Resolved");
            syncDefect(item.id);
          }),
        );
        deps.changed();
      }
    });

  const openQcTasks = (channelId: string) =>
    Effect.gen(function* () {
      if (port === null) return;
      const items = (yield* attempt(() => store.groupItems(channelId))).filter(
        (item) => item.state === "Resolved" && item.approvedAt !== null && !item.goal && item.qcTaskId === null,
      );
      if (items.length === 0 || port.group(channelId)?.archived !== false) return;
      for (const item of items) {
        const reviewers = yield* attempt(() => reviewersOf(item));
        const reviewer = reviewers[item.id % reviewers.length];
        if (reviewer === undefined) continue;
        const resolvedBy = yield* attempt(() => store.resolvedActivityId(item.id));
        const operationId = `slpc-qc:${item.id}:${resolvedBy ?? 0}`;
        const failure = yield* port
          .open(channelId, {
            operationId,
            requestMessageId: operationId,
            name: `QC ${taskName(item)}`,
            text: `${qcInstruction(item, yield* attempt(() => store.lastActivityDetail(item.id, COMPLETED)))}${teamLine(channelId, reviewer)}`,
            recipientAgentId: reviewer,
          })
          .pipe(
            Effect.as(null),
            Effect.catch((cause) => Effect.succeed(cause instanceof Error ? cause.message : String(cause))),
          );
        if (failure !== null) {
          const detail = `QC not opened: ${failure}`;
          const noted = yield* attempt(() => {
            if (store.lastActivityDetail(item.id) === detail) return false;
            store.note(item.id, SYSTEM_ACTOR, "updated", detail);
            return true;
          });
          if (noted) deps.changed();
          continue;
        }
        const task = port.taskForRequest(channelId, operationId);
        if (task === null) continue;
        yield* attempt(() => store.setQcTask(item.id, task.id));
        yield* post(
          channelId,
          `slpc-step:${item.id}:${task.id}`,
          item.assigneeAgentId,
          `${port.tag(reviewer)} ${taskName(item)} is ready for QC.`,
        );
        deps.changed();
      }
    });

  const noteQcWithoutVerdict = (channelId: string) =>
    Effect.gen(function* () {
      if (port === null) return;
      const items = (yield* attempt(() => store.groupItems(channelId))).filter(
        (item) => item.state === "Resolved" && item.qcTaskId !== null,
      );
      for (const item of items) {
        const task = port.task(channelId, item.qcTaskId ?? "");
        if (task === null || !finished(task.state)) continue;
        const detail = yield* attempt(() => store.getItem(item.id));
        if (detail === null || lastVerdict(detail.activity) !== null) continue;
        const text = `${QC_NO_VERDICT}task ${task.id} ended without a verdict.`;
        if (store.lastActivityDetail(item.id, QC_NO_VERDICT) === text) continue;
        yield* attempt(() => store.note(item.id, SYSTEM_ACTOR, "review", text));
        deps.changed();
      }
    }).pipe(report);

  const waitReason = (channelId: string, detail: SlpcItemDetail): string | null => {
    const { item, activity } = detail;
    const passed = currentVerdict(activity);
    if (passed?.result === "pass") {
      if (passed.giver === port?.personName()) return null;
      const group = port?.group(channelId);
      const lead = store.roles(channelId).find((entry) => entry.role === "lead");
      const task = port?.taskForRequest(channelId, leadOperation(item.id));
      return (task && finished(task.state)) || !group?.members.some((member) => member.agentId === lead?.agentId)
        ? "It passed QC, and no Lead closed it. Close it in Harness."
        : null;
    }
    if (passed !== null) return null;
    if (item.qcTaskId === null)
      return reviewersOf(item).length === 0
        ? "This channel has no other QC to check it. Check it and close it in Harness."
        : null;
    if (!finished(port?.task(channelId, item.qcTaskId)?.state ?? "")) return null;
    const question = asksPerson(activity) ? `${shortText(stopReason(detail))} ` : "";
    return `${question}The QC task ended without a verdict. Give the verdict in Harness.`;
  };

  const tellWhoWaits = (channelId: string) =>
    Effect.gen(function* () {
      if (port === null || port.group(channelId)?.archived !== false) return;
      for (const { id, state, approvedAt, goal } of yield* attempt(() => store.groupItems(channelId))) {
        if (state !== "Resolved" || approvedAt === null || goal) continue;
        const detail = yield* attempt(() => store.getItem(id));
        const resolved = detail?.activity.findLast((entry) => entry.newState === "Resolved");
        if (detail === null || resolved === undefined || resolved.actor === port.personName()) continue;
        const reason = yield* attempt(() => waitReason(channelId, detail));
        if (reason === null) continue;
        const text = `@${port.personName()} ${taskName(detail.item)} waits for you. ${reason}`;
        yield* post(channelId, `slpc-note:${id}:wait-${resolved.id}`, null, text);
      }
    }).pipe(report);

  const tellGoalSplit = (goalId: number, outcome: SlpcTaskOutcome): Effect.Effect<void> =>
    Effect.gen(function* () {
      const detail = yield* attempt(() => store.getItem(goalId));
      if (port === null || detail === null || detail.item.channelId === null || outcome === "cancelled") return;
      const { item, activity, children } = detail;
      const waiting = children.filter((child) => child.approvedAt === null && child.state === "New");
      const result = activity.findLast((entry) => /^(?:completed|failed): /u.test(entry.detail));
      const text =
        children.length === 0
          ? `was not split into work items. ${shortText(result?.detail.slice(result.detail.indexOf(": ") + 2) ?? "")}`
          : waiting.length > 0 && !deps.autoAccept(item.channelId ?? "")
            ? `is split. Approve ${itemNumbers(waiting.map((child) => child.id).reverse())} in Harness to start the work.`
            : null;
      if (text === null) return;
      const id = `slpc-note:${item.id}:split-${result?.id ?? 0}`;
      yield* post(detail.item.channelId, id, null, `@${port.personName()} Goal ${taskName(item)} ${text}`);
    }).pipe(report);

  const leadOperation = (itemId: number): string => `slpc-lead:${itemId}:${store.resolvedActivityId(itemId) ?? 0}`;

  const openLeadTask = (itemId: number): Effect.Effect<void> =>
    Effect.gen(function* () {
      if (!deps.enabled() || port === null) return;
      const detail = yield* attempt(() => store.getItem(itemId));
      const item = detail?.item ?? null;
      if (detail === null || item === null || item.channelId === null || item.goal) return;
      if (item.approvedAt === null || item.state !== "Resolved") return;
      const verdict = currentVerdict(detail.activity);
      if (verdict?.result !== "pass") return;
      const channelId = item.channelId;
      const group = port.group(channelId);
      if (group === null || group.archived) return;
      const lead = (yield* attempt(() => store.roles(channelId))).find((entry) => entry.role === "lead");
      if (lead === undefined || !group.members.some((member) => member.agentId === lead.agentId)) return;
      const resolvedBy = yield* attempt(() => store.resolvedActivityId(item.id));
      const operationId = yield* attempt(() => leadOperation(item.id));
      if (port.taskForRequest(channelId, operationId) !== null) return;
      yield* report(
        port.open(channelId, {
          operationId,
          requestMessageId: operationId,
          name: `Lead ${taskName(item)}`,
          text: `${leadInstruction(item, verdict.evidence)}${teamLine(channelId, lead.agentId)}`,
          recipientAgentId: lead.agentId,
        }),
      );
      const reviewer = group.members.find((member) => member.name === verdict.giver)?.agentId ?? null;
      yield* post(
        channelId,
        `slpc-step:${item.id}:${resolvedBy ?? 0}`,
        reviewer,
        `${port.tag(lead.agentId)} ${taskName(item)} passed QC. Check it and close it.`,
      );
      deps.changed();
    }).pipe(report);

  const continueAfterChildren = (itemId: number): boolean => {
    const detail = store.getItem(itemId);
    const item = detail?.item;
    if (!item || item.goal || item.approvedAt === null || item.channelId === null) return false;
    if (item.state !== "Active" || item.taskOutcome !== "completed") return false;
    if (store.openChildren(itemId).length > 0) return false;
    store.setDispatch(itemId, null, null);
    store.note(
      itemId,
      SYSTEM_ACTOR,
      "updated",
      `${REWORK}${roundOf(detail.activity)}: The child items are finished. Check their results, and finish this item now.`,
    );
    return true;
  };

  const childFinished = (parentId: number): Effect.Effect<void, SlpcBoardError> =>
    Effect.gen(function* () {
      const continued = yield* attempt(() =>
        withTransaction(deps.db, () => {
          const closed = closeGoalIfDone(parentId);
          return { closed, again: continueAfterChildren(parentId) };
        }),
      );
      if (continued.closed) yield* announce(parentId);
      if (continued.again) yield* dispatch(parentId);
    });

  const closeGoalIfDone = (goalId: number): boolean => {
    const goal = read(goalId);
    if (goal === null || !goal.goal || goal.state !== "Active") return false;
    const states = store.childStates(goalId);
    if (!states.includes("Closed") || !states.every((state) => state === "Closed" || state === "Removed")) return false;
    store.transition(goalId, "Resolved", SYSTEM_ACTOR);
    store.note(goalId, SYSTEM_ACTOR, "updated", "every child item is closed or removed: goal resolved");
    return true;
  };

  const reconcile = (channelId: string, switchedOn = false): Effect.Effect<void> =>
    Effect.gen(function* () {
      if (!deps.enabled() || port === null || port.group(channelId) === null) return;
      if (deps.autoAccept(channelId)) {
        const owned = deps.projects?.owns(channelId) === true;
        const planned = owned ? (deps.projects?.planned(channelId) ?? new Set<string>()) : null;
        for (const item of yield* attempt(() => store.groupItems(channelId))) {
          if (planned !== null && switchedOn && !planned.has(String(item.id))) continue;
          yield* acceptWaiting(item.id, switchedOn);
        }
      }
      const items = yield* attempt(() => store.groupItems(channelId));
      for (const item of items) {
        if (item.approvedAt !== null && item.rootTaskId === null) yield* dispatch(item.id);
      }
      yield* retitlesOf(channelId);
      yield* reviewResults(channelId);
      yield* takeAnsweredWork(channelId);
      yield* openQcTasks(channelId);
      yield* noteQcWithoutVerdict(channelId);
      for (const item of yield* attempt(() => store.groupItems(channelId))) {
        if (item.state === "Resolved") yield* openLeadTask(item.id);
        if (item.state === "Active") yield* childFinished(item.id);
      }
      yield* tellWhoWaits(channelId);
    }).pipe(report);

  const approveOne = (
    channelId: string | null,
    entry: { itemId: number; updatedAt: string },
    actor: string,
    automatic = false,
  ): SlpcWorkItem => {
    const current = read(entry.itemId);
    if (current === null) throw new SlpcStoreError("error.slpc.missing", `Work item ${entry.itemId} does not exist.`);
    if (current.approvedAt !== null) return current;
    if (current.channelId !== channelId) {
      throw new SlpcStoreError("error.slpc.invalid", "The work item is not in this group.");
    }
    if (current.updatedAt !== entry.updatedAt) {
      throw new SlpcStoreError("error.slpc.changed", "The work item changed after you read it. Review it again.");
    }
    if (current.channelId !== null) {
      if (current.goal || !PENDING_STATES.includes(current.state)) {
        throw new SlpcStoreError("error.slpc.invalid", "This work item is not waiting for approval.");
      }
      const members = port?.group(current.channelId)?.members.map((member) => member.agentId) ?? null;
      const isMember = (agentId: string) => members === null || members.includes(agentId);
      if (current.assigneeAgentId !== null) {
        if (!isMember(current.assigneeAgentId))
          throw new SlpcStoreError("error.slpc.assignee", "The assignee is not in this group.");
      } else {
        const role = defaultAssigneeRole(current.type);
        const holder = memberFor(current.channelId, role);
        if (holder === null) {
          throw new SlpcStoreError("error.slpc.assignee", `No group member holds the ${role} role.`);
        }
        store.assign(current.id, { agentId: holder }, actor);
      }
    }
    store.addIntervention(
      automatic
        ? { workItemId: current.id, type: "approval", source: "agent", description: "Accepted automatically" }
        : { workItemId: current.id, type: "approval", source: "human", description: "Approved" },
      actor,
    );
    return read(current.id) ?? current;
  };

  const splitStillRuns = (item: SlpcWorkItem): boolean => {
    for (let parent = read(item.parentId ?? 0); parent !== null; parent = read(parent.parentId ?? 0)) {
      if (!parent.goal) continue;
      const task = port?.task(parent.channelId ?? "", parent.rootTaskId ?? "");
      return OPEN_TASK_STATES.includes(task?.state ?? "");
    }
    return false;
  };

  const acceptWaiting: SlpcFlow["acceptWaiting"] = (itemId, explicit = false) =>
    Effect.gen(function* () {
      const item = itemId === null ? null : yield* attempt(() => read(itemId));
      if (item === null || item.channelId === null || item.goal || item.approvedAt !== null) return;
      if (!deps.enabled() || port === null || !deps.autoAccept(item.channelId)) return;
      if (yield* attempt(() => store.isImported(item.id))) return;
      if (deps.projects?.owns(item.channelId) === true && !explicit) return;
      if (item.state === "Blocked" || !PENDING_STATES.includes(item.state)) return;
      if (port.group(item.channelId)?.archived !== false || (yield* attempt(() => splitStillRuns(item)))) return;
      const refusal = yield* attempt(() =>
        withTransaction(deps.db, () =>
          approveOne(item.channelId, { itemId: item.id, updatedAt: item.updatedAt }, SYSTEM_ACTOR, true),
        ),
      ).pipe(
        Effect.as(null),
        Effect.catch((error) => Effect.succeed(error.message)),
      );
      if (refusal === null) return yield* dispatch(item.id);
      const detail = `auto accept stopped: ${refusal}`;
      if ((yield* attempt(() => store.lastActivityDetail(item.id))) === detail) return;
      yield* attempt(() => store.note(item.id, SYSTEM_ACTOR, "updated", detail));
      deps.changed();
    }).pipe(report);

  const approveItems: SlpcFlow["approveItems"] = (input, actor) =>
    Effect.gen(function* () {
      if (!deps.enabled()) return yield* Effect.fail(boardError("error.slpc.off"));
      const outcomes: SlpcApprovalOutcome[] = [];
      for (const entry of input.items) {
        const outcome = yield* attempt(() =>
          withTransaction(deps.db, () => approveOne(input.channelId, entry, actor)),
        ).pipe(
          Effect.map((item): SlpcApprovalOutcome => ({ itemId: entry.itemId, approved: true, error: null, item })),
          Effect.catch((error) =>
            Effect.succeed<SlpcApprovalOutcome>({ itemId: entry.itemId, approved: false, error, item: null }),
          ),
        );
        if (outcome.approved && outcome.item?.channelId) yield* dispatch(entry.itemId);
        outcomes.push(outcome.approved ? { ...outcome, item: yield* attempt(() => read(entry.itemId)) } : outcome);
      }
      deps.changed();
      return outcomes;
    });

  const newGoal: SlpcFlow["newGoal"] = (input, actor, bot = false) =>
    Effect.gen(function* () {
      if (!deps.enabled()) return yield* Effect.fail(boardError("error.slpc.off"));
      const group = port?.group(input.channelId) ?? null;
      if (group === null || group.archived) return yield* Effect.fail(boardError("error.slpc.invalid"));
      const team = (yield* attempt(() => store.roles(input.channelId))).filter((entry) =>
        group.members.some((member) => member.agentId === entry.agentId),
      );
      // The project scheduler plans and reviews with the project's own bots, so a project needs a main bot, not a full team.
      const owned = deps.projects?.owns(input.channelId) === true;
      const leadAgentId =
        team.find((entry) => entry.role === "lead")?.agentId ?? (owned ? group.leadAgentId : undefined);
      if (!leadAgentId || (!owned && missingSlpcRoles(team).length > 0))
        return yield* Effect.fail(boardError("error.slpc.team"));
      const goalId = yield* attempt(() =>
        withTransaction(deps.db, () => {
          const intake = store.addIntake(
            {
              workType: "Epic",
              summary: input.title.trim(),
              lane: "normal",
              createItem: true,
              channelId: input.channelId,
              goal: true,
            },
            actor,
          );
          if (intake.item === null) throw new SlpcStoreError("error.slpc.invalid", "The goal was not created.");
          const described = input.description?.trim()
            ? store.update(intake.item.id, { description: input.description.trim() }, actor)
            : intake.item;
          const assigned = store.assign(described.id, { agentId: leadAgentId }, actor);
          store.addIntervention(
            {
              workItemId: assigned.id,
              type: "approval",
              source: bot ? "agent" : "human",
              description: bot ? `Goal sent to the department by ${actor}` : "Goal set by a person",
            },
            actor,
          );
          return assigned.id;
        }),
      );
      yield* dispatch(goalId);
      deps.changed();
      return { itemId: goalId, item: read(goalId) };
    });

  const dropItem: SlpcFlow["dropItem"] = (itemId, actor) =>
    Effect.gen(function* () {
      if (!deps.enabled()) return yield* Effect.fail(boardError("error.slpc.off"));
      const before = yield* attempt(() => read(itemId));
      if (before === null) return yield* Effect.fail(boardError("error.slpc.missing"));
      const result = yield* attempt(() =>
        withTransaction(deps.db, (): SlpcApplyResult => {
          if (validateTransition(before.type, before.state, "Removed").ok) {
            store.transition(itemId, "Removed", actor);
            syncDefect(itemId);
            return { itemId, item: read(itemId) };
          }
          const children = store.getItem(itemId)?.children.length ?? 0;
          if (before.rootTaskId === null && children === 0) {
            store.remove(itemId);
            return { itemId: null, item: null };
          }
          throw new SlpcStoreError(
            "error.slpc.transition",
            `${before.type} cannot be removed from ${before.state}.`,
            allowedNextStates(before.type, before.state),
          );
        }),
      );
      if (before.rootTaskId !== null && before.channelId !== null)
        yield* cancelTask(before.channelId, before.rootTaskId);
      const projects = deps.projects;
      if (before.channelId !== null && projects?.owns(before.channelId) === true)
        yield* Effect.promise(() => projects.stopItem(before.channelId ?? "", String(itemId)));
      const parent = before.parentId;
      if (parent !== null) yield* childFinished(parent);
      deps.changed();
      return result;
    });

  const deleteItem: SlpcFlow["deleteItem"] = (itemId) =>
    Effect.gen(function* () {
      if (!deps.enabled()) return yield* Effect.fail(boardError("error.slpc.off"));
      if ((yield* attempt(() => read(itemId))) === null) return yield* Effect.fail(boardError("error.slpc.missing"));
      const doomed = yield* attempt(() =>
        store.subtreeIds(itemId).flatMap((id) => {
          const item = read(id);
          return item === null ? [] : [item];
        }),
      );
      yield* attempt(() =>
        withTransaction(deps.db, () => {
          for (const item of doomed) store.remove(item.id);
        }),
      );
      for (const item of doomed) {
        if (item.channelId === null) continue;
        if (item.rootTaskId !== null) yield* cancelTask(item.channelId, item.rootTaskId);
        if (item.qcTaskId !== null) yield* cancelTask(item.channelId, item.qcTaskId);
      }
      const parent = doomed.find((item) => item.id === itemId)?.parentId ?? null;
      if (parent !== null) yield* childFinished(parent);
      deps.changed();
      return { itemId: null, item: null };
    });

  const askForChanges: SlpcFlow["askForChanges"] = (input, actor, sender) =>
    Effect.gen(function* () {
      if (!deps.enabled()) return yield* Effect.fail(boardError("error.slpc.off"));
      const group = port?.group(input.channelId) ?? null;
      if (port === null || group === null || group.archived)
        return yield* Effect.fail(boardError("error.slpc.invalid"));
      const leadAgentId = yield* attempt(
        () => store.roles(input.channelId).find((entry) => entry.role === "lead")?.agentId ?? group.leadAgentId,
      );
      if (leadAgentId === null) return yield* Effect.fail(boardError("error.slpc.role"));
      const goal = yield* attempt(
        () =>
          store
            .groupItems(input.channelId)
            .filter((item) => item.goal)
            .at(-1) ?? null,
      );
      yield* port
        .say(input.channelId, `slpc-ask:${crypto.randomUUID()}`, input.text.trim(), leadAgentId, sender)
        .pipe(Effect.catch(() => Effect.fail(boardError("error.slpc.invalid"))));
      yield* attempt(() =>
        store.addIntervention(
          { workItemId: goal?.id ?? null, type: "correction", source: "human", description: input.text.trim() },
          actor,
        ),
      );
      deps.changed();
      return { itemId: goal?.id ?? null, item: goal };
    });

  const verdictPlan = (change: VerdictChange, writer: SlpcWriter) => {
    if (change.evidence.trim().length === 0 || Array.from(change.evidence).length > SLPC_LIMITS.text) {
      throw new SlpcStoreError("error.slpc.invalid", "The evidence must be 1 to 4000 characters.");
    }
    const detail = store.getItem(change.itemId);
    if (detail === null) throw new SlpcStoreError("error.slpc.missing", `Work item ${change.itemId} does not exist.`);
    const item = detail.item;
    if (item.channelId === null || item.goal) {
      throw new SlpcStoreError("error.slpc.invalid", "A verdict needs a work item of a group.");
    }
    if (store.isDefect(item.id)) {
      throw new SlpcStoreError("error.slpc.invalid", `Give the verdict on the parent item #${item.parentId}.`);
    }
    if (item.approvedAt === null) {
      throw new SlpcStoreError("error.slpc.notApproved", "A person has not approved this work item yet.");
    }
    const group = port?.group(item.channelId) ?? null;
    if (group === null || group.archived) {
      throw new SlpcStoreError("error.slpc.invalid", "The group does not exist or is archived.");
    }
    const prefix = change.result === "pass" ? QC_PASS : QC_FAIL;
    const note = truncate(`${prefix}${writer.name}: ${change.evidence}`);
    const last = lastVerdict(detail.activity);
    if (last?.detail === note) return { kind: "same" as const, item };
    if (item.state !== "Resolved") {
      throw new SlpcStoreError("error.slpc.notResolved", "This work item is not Resolved.");
    }
    if (last !== null) throw new SlpcStoreError("error.slpc.verdict", "A verdict is already recorded for this round.");
    return {
      kind: "record" as const,
      item,
      note,
      round: roundOf(detail.activity),
      asksForPerson: asksPerson(detail.activity),
      resolvedId: store.resolvedActivityId(item.id),
    };
  };

  const verdict: SlpcFlow["verdict"] = (change, writer) =>
    Effect.gen(function* () {
      if (!deps.enabled()) return yield* Effect.fail(boardError("error.slpc.off"));
      const plan = yield* attempt(() => verdictPlan(change, writer));
      if (plan.kind === "same") return { itemId: plan.item.id, item: plan.item };
      const { item, note, round, resolvedId, asksForPerson } = plan;
      const steps = pathTo(item.type, "Resolved", "Active");
      const mode =
        change.result === "pass"
          ? "pass"
          : steps === null || (writer.bot && (asksForPerson || round >= SLPC_MAX_ROUNDS))
            ? "escalate"
            : "rework";
      const reason = writer.bot
        ? `QC failed the work: ${change.evidence}`
        : `${writer.name} sent the work back: ${change.evidence}`;
      const defect = yield* attempt(() =>
        withTransaction(deps.db, () => {
          const latest = read(item.id);
          if (
            latest === null ||
            latest.state !== "Resolved" ||
            latest.approvedAt !== item.approvedAt ||
            store.resolvedActivityId(item.id) !== resolvedId
          ) {
            throw new SlpcStoreError(
              "error.slpc.changed",
              "The work item changed while QC was recorded. Review it again.",
            );
          }
          store.note(item.id, SYSTEM_ACTOR, "review", note);
          if (mode === "rework") {
            for (const step of steps ?? []) store.transition(item.id, step, SYSTEM_ACTOR);
            startRework(item.id, reason, writer.bot);
          }
          if (mode === "escalate") {
            if (asksForPerson) block(item.id);
            else escalate(item.id, truncate(`QC failed round ${round} of ${SLPC_MAX_ROUNDS}: ${change.evidence}`));
          }
          const bug = mode !== "pass" && writer.bot ? recordDefect(item, change.evidence, writer.name) : null;
          syncDefect(item.id);
          return bug;
        }),
      );
      if (defect !== null && item.channelId !== null && item.assigneeAgentId !== null && mode === "rework") {
        yield* post(
          item.channelId,
          `slpc-note:${item.id}:bug-${resolvedId ?? 0}`,
          writer.agentId ?? null,
          `${port?.tag(item.assigneeAgentId)} Bug #${defect.id} in ${taskName(item)}: ${shortText(change.evidence)}`,
        );
      }
      if (mode === "escalate") yield* announce(item.id);
      if (!writer.bot && item.channelId !== null && item.qcTaskId !== null) {
        yield* cancelTask(item.channelId, item.qcTaskId);
      }
      if (mode === "rework") yield* dispatch(item.id);
      if (mode === "pass") yield* openLeadTask(item.id);
      deps.changed();
      return { itemId: item.id, item: read(item.id) };
    });

  const qcNames = (channelId: string): string[] => {
    const members = port?.group(channelId)?.members ?? [];
    return store
      .roles(channelId)
      .filter((entry) => entry.role === "qc")
      .flatMap((entry) => members.filter((member) => member.agentId === entry.agentId).map((member) => member.name));
  };

  const qcGaveVerdict = (item: SlpcWorkItem): boolean => {
    const verdictNow = currentVerdict(store.getItem(item.id)?.activity ?? []);
    return verdictNow !== null && item.channelId !== null && qcNames(item.channelId).includes(verdictNow.giver);
  };

  const verdictText = (itemId: number): string => {
    const current = currentVerdict(store.getItem(itemId)?.activity ?? []);
    return current === null ? "" : ` QC ${current.result}: ${current.evidence}`;
  };

  const afterWrite: SlpcFlow["afterWrite"] = (before, after, writer) =>
    Effect.gen(function* () {
      if (before.state === "Resolved" && after.state !== "Resolved" && after.channelId !== null) {
        const channelId = after.channelId;
        if (before.rootTaskId !== null) yield* cancelTask(channelId, before.rootTaskId);
        if (before.qcTaskId !== null && !(yield* attempt(() => qcGaveVerdict(after)))) {
          yield* cancelTask(channelId, before.qcTaskId);
        }
        yield* attempt(() => store.setQcTask(after.id, null));
      }
      if (before.approvedAt !== null && after.approvedAt === null && before.rootTaskId !== null) {
        yield* attempt(() => {
          store.note(
            after.id,
            writer.name,
            "updated",
            "approval cleared: the task that ran on the old text is cancelled",
          );
        }).pipe(Effect.catch(() => Effect.void));
        if (after.channelId !== null) yield* cancelTask(after.channelId, before.rootTaskId);
      }
      if (before.approvedAt !== null && after.approvedAt === null && after.state === "Resolved" && !after.goal) {
        yield* attempt(() =>
          withTransaction(deps.db, () => {
            for (const step of pathTo(after.type, after.state, "Active") ?? [])
              store.transition(after.id, step, SYSTEM_ACTOR);
            store.setQcTask(after.id, null);
          }),
        );
        if (after.channelId !== null && before.qcTaskId !== null) yield* cancelTask(after.channelId, before.qcTaskId);
      }
      const approvedLive = after.channelId !== null && after.approvedAt !== null && !after.goal;
      if (before.state === "Resolved" && after.state !== "Resolved" && after.state !== "Closed" && approvedLive) {
        const round = yield* attempt(() => roundOf(store.getItem(after.id)?.activity ?? []));
        if (writer.bot && round >= SLPC_MAX_ROUNDS) {
          yield* attempt(() =>
            withTransaction(deps.db, () =>
              escalate(
                after.id,
                truncate(
                  `Round ${round} of ${SLPC_MAX_ROUNDS} stopped: ${writer.name} sent the work back. A person must decide.`,
                ),
              ),
            ),
          );
        } else {
          yield* attempt(() =>
            withTransaction(deps.db, () => {
              startRework(
                after.id,
                `Sent back to ${after.state} by ${writer.name}.${verdictText(after.id)}`,
                writer.bot,
              );
            }),
          );
          yield* dispatch(after.id);
        }
      }
      if (before.state === "Blocked" && after.state === "Active" && !writer.bot && approvedLive) {
        yield* attempt(() =>
          withTransaction(deps.db, () => {
            const reason = `Continued by ${writer.name}.${verdictText(after.id)}`;
            // After a form stop the person only wants the work to run again: the round stays (R-RWK-01).
            if (formStopped(after.id)) continueAfterFormStop(after.id, reason);
            else if (after.taskOutcome !== null) startRework(after.id, reason, false);
          }),
        );
        yield* dispatch(after.id);
      }
      yield* attempt(() => withTransaction(deps.db, () => syncDefect(after.id)));
      if (before.state !== after.state) yield* announce(after.id);
      const parent = after.parentId;
      if (parent !== null && before.state !== after.state && (after.state === "Closed" || after.state === "Removed")) {
        yield* childFinished(parent);
      }
      if (before.parentId !== null && before.parentId !== parent) yield* childFinished(before.parentId);
    }).pipe(report);

  const reconcileAll: SlpcFlow["reconcileAll"] = () =>
    Effect.gen(function* () {
      if (!deps.enabled()) return;
      const channels = yield* attempt(() => store.groupChannelIds());
      for (const channelId of channels) yield* reconcile(channelId);
    }).pipe(report);

  return {
    approveItems,
    newGoal,
    dropItem,
    deleteItem,
    askForChanges,
    verdict,
    afterWrite,
    acceptWaiting,
    concurrency: (channelId) => attempt(() => concurrencyOf(channelId)),
    concurrencySnapshot: (channelId) => concurrencyOf(channelId),
    reconcile,
    reconcileAll,
  };
}
