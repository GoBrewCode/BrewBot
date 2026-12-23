import type { DatabaseSync } from "node:sqlite";
import type { SlpcApplyResult, SlpcApproveInput, SlpcNewGoalInput, SlpcTaskOutcome } from "@brewbot/contracts/ipc";
import { Effect } from "effect";
import { withTransaction } from "../database/sqlite-transaction";
import { attempt, boardError } from "./slpc-attempt";
import type { SlpcBoardError } from "./slpc-board-handle";
import type { SlpcGroupPort, SlpcGroupTask } from "./slpc-group-port";
import { allowedNextStates, slpcRole, validateTransition } from "./slpc-rules";
import type { SlpcRole, SlpcState, SlpcType, SlpcWorkItem } from "./slpc-schema";
import { type SlpcStore, SlpcStoreError } from "./slpc-store";

const SYSTEM_ACTOR = "BrewBot";
const PENDING_STATES: readonly SlpcState[] = ["New", "Accepted", "Active", "Blocked"];
const CLOSED_OR_REMOVED: readonly SlpcState[] = ["Closed", "Removed"];
const OPEN_TASK_STATES: readonly string[] = ["queued", "running", "waiting"];
const RESULT_CHARACTERS = 2_000;

function finished(state: string): state is SlpcTaskOutcome {
  return state === "completed" || state === "failed" || state === "cancelled";
}

export interface SlpcFlowDependencies {
  readonly db: DatabaseSync;
  readonly store: SlpcStore;
  readonly port: SlpcGroupPort | null;
  readonly enabled: () => boolean;
  readonly changed: () => void;
  readonly onError: (error: unknown) => void;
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
  newGoal(input: SlpcNewGoalInput, actor: string): Effect.Effect<SlpcApplyResult, SlpcBoardError>;
  dropItem(itemId: number, actor: string): Effect.Effect<SlpcApplyResult, SlpcBoardError>;
  deleteItem(itemId: number): Effect.Effect<SlpcApplyResult, SlpcBoardError>;
  askForChanges(
    input: { channelId: string; text: string },
    actor: string,
  ): Effect.Effect<SlpcApplyResult, SlpcBoardError>;
  afterWrite(before: SlpcWorkItem, after: SlpcWorkItem, actor: string): Effect.Effect<void>;
  reconcile(channelId: string): Effect.Effect<void>;
  reconcileAll(): Effect.Effect<void>;
}

function pathTo(type: SlpcType, from: SlpcState, to: SlpcState): SlpcState[] | null {
  if (from === to) return [];
  if (allowedNextStates(type, from).includes(to)) return [to];
  const middle = allowedNextStates(type, from).find((next) => allowedNextStates(type, next).includes(to));
  return middle === undefined ? null : [middle, to];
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
    `Split this goal into work items with slpc_create (parentId ${goal.id}). Give each item a title, acceptance criteria and an assignee from the members below. New items wait for a person to approve them; do not start them yourself.`,
    "Members:",
    ...lines,
  ]
    .filter((line): line is string => line !== null)
    .join("\n");
}

function qcInstruction(item: SlpcWorkItem, latest: string | null): string {
  return [
    itemInstruction(item, null),
    latest === null ? null : `Result: ${latest.slice("completed: ".length)}`,
    `Check the result against the acceptance criteria. Record your verdict with slpc_intervention on item #${item.id}.`,
  ]
    .filter((line): line is string => line !== null)
    .join("\n");
}

function truncate(text: string): string {
  return Array.from(text).slice(0, RESULT_CHARACTERS).join("");
}

export function createSlpcFlow(deps: SlpcFlowDependencies): SlpcFlow {
  const { store, port } = deps;
  const inFlight = new Set<number>();

  const read = (id: number) => store.getItem(id)?.item ?? null;

  const report = <A>(effect: Effect.Effect<A, unknown>): Effect.Effect<void> =>
    effect.pipe(
      Effect.asVoid,
      Effect.catch((error) => Effect.sync(() => deps.onError(error))),
    );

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

  const dispatch = (itemId: number): Effect.Effect<void> =>
    Effect.gen(function* () {
      if (!deps.enabled() || port === null || inFlight.has(itemId)) return;
      const item = yield* attempt(() => read(itemId));
      if (item === null || item.channelId === null || item.rootTaskId !== null || item.approvedAt === null) return;
      if (CLOSED_OR_REMOVED.includes(item.state)) return;
      const group = port.group(item.channelId);
      if (group === null || group.archived) return;
      const steps = pathTo(item.type, item.state, "Active");
      if (steps === null) return;
      const assignee = item.assigneeAgentId;
      if (assignee === null || !group.members.some((member) => member.agentId === assignee)) {
        yield* failDispatch(item.id, boardError("error.slpc.assignee").message);
        return;
      }
      const roles = yield* attempt(() => store.roles(item.channelId ?? ""));
      const goalParent = item.parentId === null ? null : yield* attempt(() => read(item.parentId ?? 0));
      const text = item.goal
        ? goalInstruction(
            item,
            group.members.map((member) => ({
              ...member,
              role: roles.find((entry) => entry.agentId === member.agentId)?.role ?? null,
            })),
          )
        : itemInstruction(item, goalParent?.goal ? goalParent.title : null);
      const operationId = `slpc-dispatch:${item.id}:${item.approvedAt}`;
      inFlight.add(itemId);
      try {
        const failure = yield* port
          .open(item.channelId, { operationId, requestMessageId: operationId, text, recipientAgentId: assignee })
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
            if (latest === null || latest.approvedAt !== item.approvedAt || latest.state !== item.state) return false;
            store.setDispatch(item.id, task.id, null);
            for (const step of steps) store.transition(item.id, step, SYSTEM_ACTOR);
            store.note(item.id, SYSTEM_ACTOR, "assigned", `dispatched to agent ${assignee}`);
            return true;
          }),
        );
        if (!linked) yield* cancelTask(item.channelId, task.id);
        deps.changed();
      } finally {
        inFlight.delete(itemId);
      }
    }).pipe(report);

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
  ): void => {
    if (task.state === "completed") {
      const answer = port?.answer(channelId, task.id) ?? null;
      store.note(
        item.id,
        SYSTEM_ACTOR,
        "updated",
        truncate(`completed: ${answer ?? "The member finished without a written result."}`),
      );
    } else {
      store.note(item.id, SYSTEM_ACTOR, "updated", truncate(`${task.state}: ${task.error ?? task.state}`));
    }
    store.setDispatch(item.id, task.id, task.state);
    if (item.goal) return;
    if (task.state === "completed") moveIfAllowed(item.id, "Resolved");
    else moveIfAllowed(item.id, "Blocked");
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
              if (item.state === "Blocked" || item.state === "Resolved") moveIfAllowed(item.id, "Active");
              if (read(item.id)?.state !== "Resolved") store.setQcTask(item.id, null);
            }),
          );
          deps.changed();
          continue;
        }
        if (!finished(task.state) || item.taskOutcome === task.state) continue;
        const outcome = { ...task, state: task.state };
        yield* attempt(() => withTransaction(deps.db, () => applyTaskResult(channelId, item, outcome)));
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
      const roles = yield* attempt(() => store.roles(channelId));
      for (const item of items) {
        const reviewer = roles.find((entry) => entry.role === "qc" && entry.agentId !== item.assigneeAgentId);
        if (reviewer === undefined) continue;
        const resolvedBy = yield* attempt(() => store.resolvedActivityId(item.id));
        const operationId = `slpc-qc:${item.id}:${resolvedBy ?? 0}`;
        const failure = yield* port
          .open(channelId, {
            operationId,
            requestMessageId: operationId,
            text: qcInstruction(item, yield* attempt(() => store.lastActivityDetail(item.id, "completed: "))),
            recipientAgentId: reviewer.agentId,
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
        deps.changed();
      }
    });

  const reconcile = (channelId: string): Effect.Effect<void> =>
    Effect.gen(function* () {
      if (!deps.enabled() || port === null || port.group(channelId) === null) return;
      const items = yield* attempt(() => store.groupItems(channelId));
      for (const item of items) {
        if (item.approvedAt !== null && item.rootTaskId === null) yield* dispatch(item.id);
      }
      yield* reviewResults(channelId);
      yield* openQcTasks(channelId);
    }).pipe(report);

  const approveOne = (
    channelId: string | null,
    entry: { itemId: number; updatedAt: string },
    actor: string,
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
        const holder = store.roles(current.channelId).find((entry) => entry.role === slpcRole(current.type));
        if (holder === undefined || !isMember(holder.agentId)) {
          throw new SlpcStoreError("error.slpc.assignee", `No group member holds the ${slpcRole(current.type)} role.`);
        }
        store.assign(current.id, { agentId: holder.agentId }, actor);
      }
    }
    store.addIntervention(
      { workItemId: current.id, type: "approval", source: "human", description: "Approved" },
      actor,
    );
    return read(current.id) ?? current;
  };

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

  const newGoal: SlpcFlow["newGoal"] = (input, actor) =>
    Effect.gen(function* () {
      if (!deps.enabled()) return yield* Effect.fail(boardError("error.slpc.off"));
      const group = port?.group(input.channelId) ?? null;
      if (group === null || group.archived) return yield* Effect.fail(boardError("error.slpc.invalid"));
      const leadRole = yield* attempt(() => store.roles(input.channelId).find((entry) => entry.role === "lead"));
      if (leadRole === undefined || !group.members.some((member) => member.agentId === leadRole.agentId))
        return yield* Effect.fail(boardError("error.slpc.role"));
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
          const assigned = store.assign(described.id, { agentId: leadRole.agentId }, actor);
          store.addIntervention(
            { workItemId: assigned.id, type: "approval", source: "human", description: "Goal set by a person" },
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
      deps.changed();
      return { itemId: null, item: null };
    });

  const askForChanges: SlpcFlow["askForChanges"] = (input, actor) =>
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
        .say(input.channelId, `slpc-ask:${crypto.randomUUID()}`, input.text.trim(), leadAgentId)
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

  const afterWrite: SlpcFlow["afterWrite"] = (before, after, actor) =>
    Effect.gen(function* () {
      if (before.state === "Resolved" && after.state !== "Resolved" && before.qcTaskId !== null) {
        yield* attempt(() => store.setQcTask(after.id, null)).pipe(Effect.catch(() => Effect.void));
      }
      if (before.approvedAt !== null && after.approvedAt === null && before.rootTaskId !== null) {
        yield* attempt(() => {
          store.note(after.id, actor, "updated", "approval cleared: the task that ran on the old text is cancelled");
        }).pipe(Effect.catch(() => Effect.void));
        if (after.channelId !== null) yield* cancelTask(after.channelId, before.rootTaskId);
      }
    });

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
    afterWrite,
    reconcile,
    reconcileAll,
  };
}
