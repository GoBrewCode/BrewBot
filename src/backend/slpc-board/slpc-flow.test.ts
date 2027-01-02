// @vitest-environment node
import { DatabaseSync } from "node:sqlite";
import { sourceText } from "@brewbot/i18n/source";
import { Effect } from "effect";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { migrateBrewBotDatabase } from "../brewbot-database-schema";
import { createSlpcBoard, type SlpcBoardHandle } from "./slpc-board";
import type { SlpcAgentCaller, SlpcBoardError } from "./slpc-board-handle";
import type {
  SlpcGroup,
  SlpcGroupNote,
  SlpcGroupPort,
  SlpcGroupRequest,
  SlpcGroupTask,
  SlpcGroupTurn,
} from "./slpc-group-port";
import { FORMAL_RETURN, roundOf } from "./slpc-review";
import type { SlpcType } from "./slpc-schema";
import { SlpcStore } from "./slpc-store";

type FakeState = SlpcGroupTask["state"];

interface FakeTask {
  id: string;
  channelId: string;
  state: FakeState;
  error: string | null;
  answer: string | null;
  requestMessageId: string;
  instruction: string;
  recipient: string | null;
}

class FakeGroups implements SlpcGroupPort {
  readonly known = new Map<string, FakeTask>();
  readonly opened = new Map<string, string>();
  readonly says: { channelId: string; text: string; recipientAgentId: string }[] = [];
  readonly stopped: string[] = [];
  readonly cancelled: string[] = [];
  readonly groups = new Map<string, SlpcGroup>();
  refuseOpen = false;
  #next = 1;

  group(channelId: string): SlpcGroup | null {
    return this.groups.get(channelId) ?? null;
  }

  taskForRequest(channelId: string, requestMessageId: string): SlpcGroupTask | null {
    const task = [...this.known.values()].find(
      (candidate) => candidate.channelId === channelId && candidate.requestMessageId === requestMessageId,
    );
    return task ? view(task) : null;
  }

  task(channelId: string, taskId: string): SlpcGroupTask | null {
    const task = this.known.get(taskId);
    return task && task.channelId === channelId ? view(task) : null;
  }

  interruptedTask(channelId: string, taskId: string): string | null {
    const task = this.known.get(taskId);
    return task !== undefined && task.channelId === channelId && task.state === "paused" ? taskId : null;
  }

  turns(): SlpcGroupTurn[] {
    return [];
  }

  tasks(channelId: string): ReadonlyMap<string, SlpcGroupTask> {
    return new Map(
      [...this.known.values()].filter((item) => item.channelId === channelId).map((item) => [item.id, view(item)]),
    );
  }

  answer(_channelId: string, taskId: string): string | null {
    return this.known.get(taskId)?.answer ?? null;
  }

  open(channelId: string, request: SlpcGroupRequest): Effect.Effect<void, unknown> {
    if (this.refuseOpen) return Effect.fail(new Error("the group refused the request"));
    if (!this.opened.has(request.operationId)) {
      const id = `task-${this.#next++}`;
      this.opened.set(request.operationId, id);
      this.known.set(id, {
        id,
        channelId,
        state: "queued",
        error: null,
        answer: null,
        requestMessageId: request.requestMessageId,
        instruction: request.text,
        recipient: request.recipientAgentId,
      });
    }
    return Effect.void;
  }

  stop(channelId: string, taskId: string): Effect.Effect<void, unknown> {
    const task = this.known.get(taskId);
    if (task && task.channelId === channelId && (task.state === "queued" || task.state === "running")) {
      task.state = "paused";
      this.stopped.push(taskId);
    }
    return Effect.void;
  }

  cancel(channelId: string, taskId: string): Effect.Effect<void, unknown> {
    const task = this.known.get(taskId);
    if (task && task.channelId === channelId && (task.state === "paused" || task.state === "failed")) {
      task.state = "cancelled";
      this.cancelled.push(taskId);
    }
    return Effect.void;
  }

  say(channelId: string, _operationId: string, text: string, recipientAgentId: string): Effect.Effect<void, unknown> {
    this.says.push({ channelId, text, recipientAgentId });
    return Effect.void;
  }

  readonly notes = new Map<string, { fromAgentId: string | null; text: string }>();

  tag(agentId: string): string {
    return `@${agentId}`;
  }

  personName(): string {
    return "you";
  }

  answered: { taskId: string; text: string } | null = null;

  resultAfterPerson(): { taskId: string; text: string } | null {
    return this.answered;
  }

  note(_channelId: string, note: SlpcGroupNote): Effect.Effect<void, unknown> {
    if (!this.notes.has(note.id)) this.notes.set(note.id, { fromAgentId: note.fromAgentId, text: note.text });
    return Effect.void;
  }

  finish(taskId: string, state: "completed" | "failed" | "cancelled", detail: string): void {
    const task = this.known.get(taskId);
    if (!task) throw new Error(`no task ${taskId}`);
    task.state = state;
    if (state === "completed") task.answer = detail;
    else task.error = detail;
  }

  setState(taskId: string, state: FakeState): void {
    const task = this.known.get(taskId);
    if (!task) throw new Error(`no task ${taskId}`);
    task.state = state;
  }

  tasksFor(recipient: string): FakeTask[] {
    return [...this.known.values()].filter((task) => task.recipient === recipient);
  }
}

function view(task: FakeTask): SlpcGroupTask {
  return { id: task.id, state: task.state, error: task.error };
}

const databases: DatabaseSync[] = [];
const boards: SlpcBoardHandle[] = [];
let db: DatabaseSync;
let groups: FakeGroups;
let tick: number;

const GROUP = "group-a";

beforeEach(() => {
  db = new DatabaseSync(":memory:");
  databases.push(db);
  db.exec("PRAGMA foreign_keys = ON");
  migrateBrewBotDatabase(db);
  tick = 0;
  addChannel(GROUP, ["bot-lead", "bot-peer", "bot-qc", "bot-sup"]);
  addChannel("group-b", ["bot-other"]);
  groups = new FakeGroups();
  groups.groups.set(GROUP, group(GROUP, "bot-lead", ["bot-lead", "bot-peer", "bot-qc", "bot-sup"]));
});

afterEach(async () => {
  for (const board of boards.splice(0)) await Effect.runPromise(board.close());
  for (const connection of databases.splice(0)) connection.close();
});

function addChannel(channelId: string, agentIds: readonly string[]): void {
  db.prepare("INSERT INTO projection_channels (channel_id, channel_json) VALUES (?, ?)").run(
    channelId,
    JSON.stringify({ channelId, members: agentIds.map((agentId) => ({ agentId })) }),
  );
}

function group(id: string, lead: string | null, members: readonly string[]): SlpcGroup {
  return {
    id,
    name: id,
    leadAgentId: lead,
    members: members.map((agentId) => ({ agentId, name: `name-${agentId}` })),
    archived: false,
  };
}

async function openBoard(
  port: SlpcGroupPort | null = groups,
  connection: DatabaseSync = db,
  changed: () => void = () => {},
): Promise<SlpcBoardHandle> {
  const board = await Effect.runPromise(
    createSlpcBoard({
      database: { connection },
      changed,
      now: () => new Date(Date.UTC(2026, 11, 23, 12, 0, tick++)),
      group: port,
      onError: (error) => {
        throw error;
      },
    }),
  );
  boards.push(board);
  await Effect.runPromise(board.setSettings({ enabled: true }));
  return board;
}

function store(): SlpcStore {
  return new SlpcStore(db, () => "2026-12-23T10:00:00.000Z");
}

function bot(agentId: string, channelId: string | null = GROUP): SlpcAgentCaller {
  return { agentId, name: `name-${agentId}`, channelId };
}

async function setRole(board: SlpcBoardHandle, agentId: string, role: "supervisor" | "lead" | "peer" | "qc" | null) {
  return Effect.runPromise(board.setRole({ channelId: GROUP, agentId, role }));
}

async function withRoles(board: SlpcBoardHandle): Promise<void> {
  await setRole(board, "bot-lead", "lead");
  await setRole(board, "bot-peer", "peer");
  await setRole(board, "bot-qc", "qc");
  await setRole(board, "bot-sup", "supervisor");
}

function task(
  type: "Task" | "Bug" | "Feature" | "Epic",
  title: string,
  extra: { parentId?: number; description?: string; acceptanceCriteria?: string } = {},
) {
  return store().create({ type, title, channelId: GROUP, ...extra }, "you");
}

async function itemOf(board: SlpcBoardHandle, id: number) {
  const detail = await Effect.runPromise(board.item(id));
  if (!detail) throw new Error(`no item ${id}`);
  return detail.item;
}

async function activityOf(board: SlpcBoardHandle, id: number): Promise<string[]> {
  const detail = await Effect.runPromise(board.item(id));
  return detail?.activity.map((entry) => entry.detail) ?? [];
}

async function approveOne(board: SlpcBoardHandle, id: number, channelId: string | null = GROUP) {
  const item = await itemOf(board, id);
  return Effect.runPromise(
    board.approve({ channelId: channelId ?? GROUP, items: [{ itemId: id, updatedAt: item.updatedAt }] }, "you"),
  );
}

async function codeOf<A>(effect: Effect.Effect<A, SlpcBoardError>): Promise<string | null> {
  return Effect.runPromise(
    effect.pipe(
      Effect.as(null),
      Effect.catch((error) => Effect.succeed(error.code)),
    ),
  );
}

function rootOf(id: number): string | null {
  const row = db.prepare("SELECT root_task_id AS root FROM slpc_work_items WHERE id = ?").get(id);
  const root = row?.root;
  return typeof root === "string" ? root : null;
}

function countRows(sql: string): number {
  return Number(db.prepare(sql).get()?.n ?? 0);
}

describe("R-SW-12 goals and the split into child items", () => {
  it("R-SW-12 a new goal is one approved Epic item in the group, assigned to the lead, with one lead task", async () => {
    const board = await openBoard();
    await withRoles(board);
    const created = await Effect.runPromise(
      board.newGoal({ channelId: GROUP, title: "Demo goal", description: "Make it work" }, "you"),
    );

    expect(created.item?.goal).toBe(true);
    expect(created.item?.type).toBe("Epic");
    expect(created.item?.assigneeAgentId).toBe("bot-lead");
    expect(created.item?.approvedAt).not.toBeNull();
    expect(created.item?.rootTaskId).not.toBeNull();
    expect(created.item?.state).toBe("Active");
    expect(groups.tasksFor("bot-lead")).toHaveLength(1);
    expect(countRows("SELECT COUNT(*) AS n FROM slpc_intakes")).toBe(1);
  });

  it("R-ORG-03 the chief of staff sends a goal from another chat, and the lead of that department gets it", async () => {
    const board = await openBoard();
    await withRoles(board);
    const chief = { agentId: "bot-chief", name: "Chief of staff", channelId: null };
    const goal = { channelId: GROUP, title: "Company goal" };
    expect(await codeOf(board.newGoalAsAgent(goal, chief))).toBe("error.slpc.role");
    expect(await codeOf(board.newGoalAsAgent(goal, { ...chief, agentId: "bot-lead" }))).toBe("error.slpc.role");

    db.prepare(
      "UPDATE projection_channels SET channel_json = json_insert(channel_json, '$.members[#]', json('{\"agentId\":\"bot-chief\"}')) WHERE channel_id = ?",
    ).run(GROUP);
    await Effect.runPromise(board.setRole({ channelId: GROUP, agentId: "bot-chief", role: "chief" }));
    const created = await Effect.runPromise(board.newGoalAsAgent(goal, chief));

    expect(created.item?.assigneeAgentId).toBe("bot-lead");
    expect(groups.tasksFor("bot-lead")).toHaveLength(1);
    const detail = await Effect.runPromise(board.item(created.itemId ?? 0));
    expect(detail?.interventions.map((entry) => entry.source)).toEqual(["agent"]);
  });

  it("R-SW-12 the lead's instruction names the goal, its #id, and each group member with the role", async () => {
    const board = await openBoard();
    await withRoles(board);
    const created = await Effect.runPromise(board.newGoal({ channelId: GROUP, title: "Demo goal" }, "you"));
    const [sent] = groups.tasksFor("bot-lead");

    expect(sent?.instruction).toContain(`Goal #${created.itemId}: Demo goal`);
    expect(sent?.instruction).toContain("slpc_create");
    expect(sent?.instruction).toContain("bot-peer");
    expect(sent?.instruction).toContain("role peer");
  });

  it("R-SW-12 the goal creates no child items: the lead creates them later, in New, with no task", async () => {
    const board = await openBoard();
    await withRoles(board);
    const created = await Effect.runPromise(board.newGoal({ channelId: GROUP, title: "Demo goal" }, "you"));
    const child = store().create({ type: "Task", title: "Child", parentId: created.itemId ?? 0 }, "name-bot-lead");
    const detail = await itemOf(board, child.id);

    expect(child.channelId).toBe(GROUP);
    expect(detail.state).toBe("New");
    expect(detail.approvedAt).toBeNull();
    expect(detail.rootTaskId).toBeNull();
    expect(groups.tasksFor("bot-peer")).toHaveLength(0);
  });

  it("R-SW-12 a goal is refused when Harness is off, and no task is opened", async () => {
    const board = await openBoard();
    await withRoles(board);
    await Effect.runPromise(board.setSettings({ enabled: false }));

    expect(await codeOf(board.newGoal({ channelId: GROUP, title: "Off" }, "you"))).toBe("error.slpc.off");
    expect(groups.known.size).toBe(0);
  });

  it("R-SW-12 a goal is refused for a group that does not exist and for a group without a full team", async () => {
    const board = await openBoard();
    await withRoles(board);
    expect(await codeOf(board.newGoal({ channelId: "missing", title: "Nowhere" }, "you"))).toBe("error.slpc.invalid");
    groups.groups.set("group-b", group("group-b", null, ["bot-other"]));
    expect(await codeOf(board.newGoal({ channelId: "group-b", title: "No lead" }, "you"))).toBe("error.slpc.team");
    await setRole(board, "bot-qc", null);
    expect(await codeOf(board.newGoal({ channelId: GROUP, title: "No QC" }, "you"))).toBe("error.slpc.team");
  });

  it("R-SW-12 a child set under a parent of another group is refused on update", async () => {
    const other = store().create({ type: "Epic", title: "Other group", channelId: "group-b" }, "you");
    const mine = task("Task", "Mine");
    expect(() => store().update(mine.id, { parentId: other.id }, "you")).toThrow();
  });
});

describe("R-SW-13 approval by a person", () => {
  it("R-SW-13 an unapproved child shows as pending in the group and in the overview count", async () => {
    const board = await openBoard();
    await withRoles(board);
    const pending = task("Task", "Waiting");
    const list = await Effect.runPromise(board.items({ filter: { channelId: GROUP, approval: "pending" } }));
    const overview = await Effect.runPromise(board.overview());

    expect(list.items.map((entry) => entry.id)).toContain(pending.id);
    expect(overview.pendingApproval).toBe(1);
  });

  it("R-SW-13 approve writes approved_at, approved_by and an approval intervention from a person", async () => {
    const board = await openBoard();
    await withRoles(board);
    const item = task("Task", "Approve me");
    const result = await approveOne(board, item.id);
    const detail = await Effect.runPromise(board.item(item.id));

    expect(result.items[0]?.approved).toBe(true);
    expect(detail?.item.approvedBy).toBe("you");
    expect(detail?.interventions.some((entry) => entry.type === "approval" && entry.source === "human")).toBe(true);
  });

  it("R-SW-13 approve all: each item of a batch is approved, and a stale item does not stop the others", async () => {
    const board = await openBoard();
    await withRoles(board);
    const first = task("Task", "First");
    const second = task("Task", "Second");
    const firstItem = await itemOf(board, first.id);
    const result = await Effect.runPromise(
      board.approve(
        {
          channelId: GROUP,
          items: [
            { itemId: first.id, updatedAt: firstItem.updatedAt },
            { itemId: second.id, updatedAt: "2000-01-01T00:00:00.000Z" },
          ],
        },
        "you",
      ),
    );

    expect(result.items.map((entry) => [entry.itemId, entry.approved, entry.error])).toEqual([
      [first.id, true, null],
      [second.id, false, sourceText("error.slpc.changed")],
    ]);
    expect((await itemOf(board, second.id)).approvedAt).toBeNull();
  });

  it("R-SW-13 an item changed after the person read it is refused with error.slpc.changed", async () => {
    const board = await openBoard();
    await withRoles(board);
    const item = task("Task", "Changed");
    await Effect.runPromise(board.apply({ kind: "update", itemId: item.id, title: "Changed again" }, "you"));
    const stale = await Effect.runPromise(
      board.approve({ channelId: GROUP, items: [{ itemId: item.id, updatedAt: item.updatedAt }] }, "you"),
    );
    expect(stale.items[0]?.error).toBe(sourceText("error.slpc.changed"));
    expect((await itemOf(board, item.id)).approvedAt).toBeNull();
  });

  it("R-SW-13 editing the title, the criteria or the assignee of an approved item asks for approval again", async () => {
    const board = await openBoard();
    await withRoles(board);
    const item = task("Task", "Edit me");
    await approveOne(board, item.id);
    const edited = await Effect.runPromise(
      board.apply({ kind: "update", itemId: item.id, acceptanceCriteria: "New bar" }, "you"),
    );

    expect(edited.item?.approvedAt).toBeNull();
    expect(edited.item?.state).toBe("Active");
  });

  it("R-SW-13 editing an item that is not approved keeps it waiting for approval", async () => {
    const board = await openBoard();
    await withRoles(board);
    const item = task("Task", "Still waiting");
    const edited = await Effect.runPromise(board.apply({ kind: "update", itemId: item.id, title: "Renamed" }, "you"));

    expect(edited.item?.approvedAt).toBeNull();
    expect(edited.item?.title).toBe("Renamed");
  });

  it("R-SW-13 drop removes a New item that never ran", async () => {
    const board = await openBoard();
    await withRoles(board);
    const item = task("Task", "Drop me");
    const dropped = await Effect.runPromise(board.dropItem(item.id, "you"));

    expect(dropped.item?.state).toBe("Removed");
  });

  it("R-SW-13 drop deletes a Feature in New that has no children and never ran", async () => {
    const board = await openBoard();
    await withRoles(board);
    const item = task("Feature", "Delete me");
    await Effect.runPromise(board.dropItem(item.id, "you"));

    expect(await Effect.runPromise(board.item(item.id))).toBeNull();
  });

  it("R-SW-13 drop refuses an Epic that has a running task and no move to Removed", async () => {
    const board = await openBoard();
    await withRoles(board);
    const item = task("Epic", "Running");
    store().transition(item.id, "Active", "you");
    store().setDispatch(item.id, "task-x", null);

    expect(await codeOf(board.dropItem(item.id, "you"))).toBe("error.slpc.transition");
  });

  it("R-SW-13 ask for changes sends the text to the lead and records a correction from a person", async () => {
    const board = await openBoard();
    await withRoles(board);
    const result = await Effect.runPromise(
      board.askForChanges({ channelId: GROUP, text: "Split this further" }, "you"),
    );

    expect(groups.says).toEqual([{ channelId: GROUP, text: "Split this further", recipientAgentId: "bot-lead" }]);
    expect(result.itemId).toBeNull();
    expect(
      countRows("SELECT COUNT(*) AS n FROM slpc_interventions WHERE type = 'correction' AND source = 'human'"),
    ).toBe(1);
  });

  it("R-SW-13 a bot cannot approve by any tool, and no SLPC change of a bot sets approved_at", async () => {
    const board = await openBoard();
    await withRoles(board);
    const item = task("Task", "Bot target");
    const attempts = [
      {
        kind: "intervention" as const,
        itemId: item.id,
        type: "approval" as const,
        source: "agent" as const,
        description: "ok",
      },
      {
        kind: "intervention" as const,
        itemId: item.id,
        type: "approval" as const,
        source: "human" as const,
        description: "ok",
      },
      { kind: "transition" as const, itemId: item.id, state: "Active" as const },
      { kind: "update" as const, itemId: item.id, title: "Bot edit" },
      { kind: "assign" as const, itemId: item.id, assignee: { agentId: "bot-peer" } },
    ];
    for (const change of attempts) {
      await Effect.runPromise(board.applyAsAgent(change, bot("bot-peer"))).catch(() => undefined);
    }
    expect((await itemOf(board, item.id)).approvedAt).toBeNull();
  });

  it("R-SW-13 Harness off refuses approval and opens no task", async () => {
    const board = await openBoard();
    await withRoles(board);
    const item = task("Task", "Off");
    await Effect.runPromise(board.setSettings({ enabled: false }));

    expect(
      await codeOf(board.approve({ channelId: GROUP, items: [{ itemId: item.id, updatedAt: item.updatedAt }] }, "you")),
    ).toBe("error.slpc.off");
    expect(groups.known.size).toBe(0);
  });

  it("R-SW-13 an approval with no member holding the item role is refused with error.slpc.assignee", async () => {
    const board = await openBoard();
    await withRoles(board);
    await setRole(board, "bot-peer", null);
    const item = task("Task", "No peer");
    const result = await approveOne(board, item.id);

    expect(result.items[0]?.error).toBe(sourceText("error.slpc.assignee"));
    expect((await itemOf(board, item.id)).approvedAt).toBeNull();
  });

  it("R-SW-13 an assignee label is replaced by the group member who holds the role, and an outsider is refused", async () => {
    const board = await openBoard();
    await withRoles(board);
    const labelled = task("Task", "Labelled");
    store().assign(labelled.id, { label: "Dana" }, "you");
    const outsider = task("Task", "Outsider");
    store().assign(outsider.id, { agentId: "bot-outsider" }, "you");

    await approveOne(board, labelled.id);
    const refused = await approveOne(board, outsider.id);

    expect((await itemOf(board, labelled.id)).assigneeAgentId).toBe("bot-peer");
    expect(refused.items[0]?.error).toBe(sourceText("error.slpc.assignee"));
  });
});

describe("R-SW-14 dispatch of approved items", () => {
  it("R-SW-14 an approved item opens exactly one task for its assignee, sets root_task_id and moves to Active", async () => {
    const board = await openBoard();
    await withRoles(board);
    const item = task("Task", "Dispatch me", { description: "Some detail", acceptanceCriteria: "It runs" });
    await approveOne(board, item.id);
    const detail = await itemOf(board, item.id);
    const sent = groups.tasksFor("bot-peer");

    expect(sent).toHaveLength(1);
    expect(detail.rootTaskId).toBe(sent[0]?.id ?? null);
    expect(detail.state).toBe("Active");
    expect(await activityOf(board, item.id)).toContain("dispatched to agent bot-peer");
  });

  it("R-SW-14 the bot's text carries the title, the description, the criteria and the #id", async () => {
    const board = await openBoard();
    await withRoles(board);
    const item = task("Task", "Dispatch me", { description: "Some detail", acceptanceCriteria: "It runs" });
    await approveOne(board, item.id);
    const [sent] = groups.tasksFor("bot-peer");

    expect(sent?.instruction).toContain(`#${item.id}`);
    expect(sent?.instruction).toContain("Dispatch me");
    expect(sent?.instruction).toContain("Some detail");
    expect(sent?.instruction).toContain("It runs");
  });

  it("R-SW-14 pressing approve twice opens one task", async () => {
    const board = await openBoard();
    await withRoles(board);
    const item = task("Task", "Twice");
    await approveOne(board, item.id);
    await approveOne(board, item.id);

    expect(groups.known.size).toBe(1);
  });

  it("R-SW-14 a crash after the task opened but before root_task_id was written opens no second task", async () => {
    const board = await openBoard();
    await withRoles(board);
    const item = task("Task", "Crash");
    await approveOne(board, item.id);
    const root = rootOf(item.id);
    db.prepare("UPDATE slpc_work_items SET root_task_id = NULL, state = 'New' WHERE id = ?").run(item.id);
    const restarted = await openBoard(groups);
    await Effect.runPromise(restarted.reconcileAll());

    expect(groups.known.size).toBe(1);
    expect(rootOf(item.id)).toBe(root);
  });

  it("R-SW-14 an approved item that was not dispatched before a restart is dispatched once at start", async () => {
    const offline = await openBoard(null);
    await withRoles(offline);
    const item = task("Task", "Restart me");
    await approveOne(offline, item.id, GROUP);
    expect(rootOf(item.id)).toBeNull();

    const online = await openBoard(groups);
    await Effect.runPromise(online.reconcileAll());
    await Effect.runPromise(online.reconcileAll());

    expect(groups.tasksFor("bot-peer")).toHaveLength(1);
    expect(rootOf(item.id)).not.toBeNull();
  });

  it("R-SW-14 an item that is not approved is never dispatched, also after a restart", async () => {
    const board = await openBoard();
    await withRoles(board);
    const item = task("Task", "Not yet");
    await Effect.runPromise(board.reconcileAll());
    const restarted = await openBoard(groups);
    await Effect.runPromise(restarted.reconcileAll());

    expect(groups.known.size).toBe(0);
    expect(rootOf(item.id)).toBeNull();
  });

  it("R-SW-14 a Bug without an assignee is dispatched to the first peer, never to the qc member", async () => {
    const board = await openBoard();
    await withRoles(board);
    const bug = task("Bug", "A bug");
    await approveOne(board, bug.id);

    expect(groups.tasksFor("bot-peer")).toHaveLength(1);
    expect(groups.tasksFor("bot-qc")).toHaveLength(0);
  });

  it("R-SW-14 a failed dispatch keeps the approval, writes one activity with the reason, and is tried again at reconcile", async () => {
    const board = await openBoard();
    await withRoles(board);
    const item = task("Task", "Refused");
    groups.refuseOpen = true;
    await approveOne(board, item.id);
    await approveOne(board, item.id);
    const detail = await itemOf(board, item.id);

    expect(detail.approvedAt).not.toBeNull();
    expect(rootOf(item.id)).toBeNull();
    expect((await activityOf(board, item.id)).filter((entry) => entry.startsWith("dispatch failed:"))).toHaveLength(1);

    groups.refuseOpen = false;
    await Effect.runPromise(board.reconcile(GROUP));
    expect(rootOf(item.id)).not.toBeNull();
  });
});

describe("R-SW-15 results return to the item", () => {
  async function dispatched(type: "Task" | "Bug" = "Task") {
    const board = await openBoard();
    await withRoles(board);
    const item = task(type, `Result ${type}`);
    await approveOne(board, item.id);
    const [sent] = groups.tasksFor("bot-peer");
    return { board, item, taskId: sent?.id ?? "" };
  }

  it("R-SW-15 a completed task writes an activity with the summary and moves Active to Resolved", async () => {
    const { board, item, taskId } = await dispatched();
    groups.finish(taskId, "completed", "All checks pass.");
    await Effect.runPromise(board.reconcile(GROUP));
    const detail = await itemOf(board, item.id);

    expect(detail.state).toBe("Resolved");
    expect(detail.taskOutcome).toBe("completed");
    expect((await activityOf(board, item.id)).some((entry) => entry.includes("All checks pass."))).toBe(true);
  });

  it("R-SW-15 the same result is written once, also when reconcile runs again", async () => {
    const { board, item, taskId } = await dispatched();
    groups.finish(taskId, "completed", "Once only.");
    await Effect.runPromise(board.reconcile(GROUP));
    await Effect.runPromise(board.reconcile(GROUP));

    expect((await activityOf(board, item.id)).filter((entry) => entry.includes("Once only."))).toHaveLength(1);
  });

  it("R-SW-15 a failed Task writes the error, records the outcome and moves to Blocked", async () => {
    const { board, item, taskId } = await dispatched();
    groups.finish(taskId, "failed", "Build broke.");
    await Effect.runPromise(board.reconcile(GROUP));
    const detail = await itemOf(board, item.id);

    expect(detail.state).toBe("Blocked");
    expect(detail.taskOutcome).toBe("failed");
    expect((await activityOf(board, item.id)).some((entry) => entry.includes("Build broke."))).toBe(true);
  });

  it("R-SW-15 a cancelled task writes an activity, records the outcome and moves a Task to Blocked", async () => {
    const { board, item, taskId } = await dispatched();
    groups.finish(taskId, "cancelled", "Stopped by a person.");
    await Effect.runPromise(board.reconcile(GROUP));
    const detail = await itemOf(board, item.id);

    expect(detail.state).toBe("Blocked");
    expect(detail.taskOutcome).toBe("cancelled");
  });

  it("R-SW-15 a failed Bug moves to Blocked with the outcome shown", async () => {
    const { board, item, taskId } = await dispatched("Bug");
    groups.finish(taskId, "failed", "Still broken.");
    await Effect.runPromise(board.reconcile(GROUP));
    const detail = await itemOf(board, item.id);

    expect(detail.state).toBe("Blocked");
    expect(detail.taskOutcome).toBe("failed");
  });

  it("R-SW-15 running the task again moves the item back to Active and clears the outcome", async () => {
    const { board, item, taskId } = await dispatched();
    groups.finish(taskId, "failed", "Retry me.");
    await Effect.runPromise(board.reconcile(GROUP));
    groups.setState(taskId, "queued");
    await Effect.runPromise(board.reconcile(GROUP));
    const detail = await itemOf(board, item.id);

    expect(detail.state).toBe("Active");
    expect(detail.taskOutcome).toBeNull();
  });

  it("R-SW-15 a Closed item does not change when its task finishes later", async () => {
    const { board, item, taskId } = await dispatched();
    groups.finish(taskId, "completed", "Done.");
    await Effect.runPromise(board.reconcile(GROUP));
    store().transition(item.id, "Closed", "you");
    const before = await activityOf(board, item.id);
    await Effect.runPromise(board.reconcile(GROUP));

    expect((await itemOf(board, item.id)).state).toBe("Closed");
    expect(await activityOf(board, item.id)).toEqual(before);
  });

  it("R-SW-15 the goal keeps its Active state when its task completes, and only writes an activity", async () => {
    const board = await openBoard();
    await withRoles(board);
    const created = await Effect.runPromise(board.newGoal({ channelId: GROUP, title: "Goal result" }, "you"));
    const [sent] = groups.tasksFor("bot-lead");
    groups.finish(sent?.id ?? "", "completed", "Split into three items.");
    await Effect.runPromise(board.reconcile(GROUP));
    const detail = await itemOf(board, created.itemId ?? 0);

    expect(detail.state).toBe("Active");
    expect((await activityOf(board, detail.id)).some((entry) => entry.includes("Split into three items."))).toBe(true);
  });

  it("R-SW-15 an edit after dispatch cancels the old task, and its late result changes nothing", async () => {
    const { board, item, taskId } = await dispatched();
    await Effect.runPromise(board.apply({ kind: "update", itemId: item.id, title: "Edited after dispatch" }, "you"));
    groups.finish(taskId, "completed", "Late result.");
    await Effect.runPromise(board.reconcile(GROUP));
    const detail = await itemOf(board, item.id);

    expect(groups.stopped).toContain(taskId);
    expect(groups.cancelled).toContain(taskId);
    expect(detail.rootTaskId).toBeNull();
    expect(detail.approvedAt).toBeNull();
    expect((await activityOf(board, item.id)).some((entry) => entry.includes("Late result."))).toBe(false);
  });

  it("R-SW-15 an item with a Resolved state and a QC member gets one QC task for the QC bot, not the assignee", async () => {
    const { board, item, taskId } = await dispatched();
    groups.finish(taskId, "completed", "Ready for QC.");
    await Effect.runPromise(board.reconcile(GROUP));
    const qc = groups.tasksFor("bot-qc");
    const detail = await itemOf(board, item.id);

    expect(qc).toHaveLength(1);
    expect(qc[0]?.instruction).toContain("slpc_verdict");
    expect(detail.qcTaskId).toBe(qc[0]?.id ?? null);
  });

  it("R-SW-15 the QC task carries the written result, and a rerun that resolves again opens a new QC task", async () => {
    const board = await openBoard();
    await withRoles(board);
    const item = task("Task", "Reworked twice");
    await approveOne(board, item.id);
    const root = rootOf(item.id) ?? "";
    groups.finish(root, "completed", "first result");
    await Effect.runPromise(board.reconcile(GROUP));
    expect(groups.tasksFor("bot-qc").map((entry) => entry.instruction)[0]).toContain("first result");

    groups.setState(root, "running");
    await Effect.runPromise(board.reconcile(GROUP));
    expect(await itemOf(board, item.id)).toMatchObject({ state: "Active", qcTaskId: null });
    groups.finish(root, "completed", "second result");
    await Effect.runPromise(board.reconcile(GROUP));

    const reviews = groups.tasksFor("bot-qc");
    expect(reviews).toHaveLength(2);
    expect(reviews[1]?.instruction).toContain("second result");
  });

  it("R-SW-15 a reconcile with nothing new sends no change event", async () => {
    let changes = 0;
    const board = await openBoard(groups, db, () => {
      changes += 1;
    });
    await withRoles(board);
    const item = task("Task", "Quiet");
    await approveOne(board, item.id);
    groups.setState(rootOf(item.id) ?? "", "running");
    await Effect.runPromise(board.reconcile(GROUP));
    changes = 0;

    await Effect.runPromise(board.reconcile(GROUP));
    await Effect.runPromise(board.reconcile(GROUP));

    expect(changes).toBe(0);
  });

  it("R-SW-14 an edit removes the link to the old task in the same write, so a new approval opens a new task", async () => {
    const board = await openBoard();
    await withRoles(board);
    const item = task("Task", "Edited");
    await approveOne(board, item.id);
    const first = rootOf(item.id);

    store().update(item.id, { title: "Edited again" }, "you");
    expect(rootOf(item.id)).toBeNull();
    await approveOne(board, item.id);

    expect(rootOf(item.id)).not.toBeNull();
    expect(rootOf(item.id)).not.toBe(first);
  });

  it("R-SW-13 a person can still record an approval on an item without a group, and it opens no task", async () => {
    const board = await openBoard();
    const item = store().create({ type: "Task", title: "No group" }, "you");

    const result = await Effect.runPromise(
      board.apply(
        { kind: "intervention", itemId: item.id, type: "approval", source: "human", description: "Fine" },
        "you",
      ),
    );

    expect(result.item?.approvedBy).toBe("you");
    expect(groups.known.size).toBe(0);
  });

  it("R-SW-14 turning Harness on dispatches what waited", async () => {
    const board = await openBoard();
    await withRoles(board);
    const item = task("Task", "Waited");
    groups.refuseOpen = true;
    await approveOne(board, item.id);
    await Effect.runPromise(board.setSettings({ enabled: false }));
    groups.refuseOpen = false;
    await Effect.runPromise(board.setSettings({ enabled: true }));

    expect(rootOf(item.id)).not.toBeNull();
  });

  it("R-SW-15 without a QC member in the group, a Resolved item gets no QC task", async () => {
    const { board, item, taskId } = await dispatched();
    await setRole(board, "bot-qc", null);
    groups.finish(taskId, "completed", "No QC here.");
    await Effect.runPromise(board.reconcile(GROUP));

    expect(groups.tasksFor("bot-qc")).toHaveLength(0);
    expect((await itemOf(board, item.id)).qcTaskId).toBeNull();
  });

  it("R-SW-15 the only QC member is the assignee of the item, so no QC task is opened", async () => {
    const board = await openBoard();
    await withRoles(board);
    const bug = make("Bug", "Own bug", "bot-qc");
    await approveOne(board, bug.id);
    const [sent] = groups.tasksFor("bot-qc");
    groups.finish(sent?.id ?? "", "completed", "Fixed.");
    await Effect.runPromise(board.reconcile(GROUP));

    expect(groups.tasksFor("bot-qc")).toHaveLength(1);
    expect((await itemOf(board, bug.id)).qcTaskId).toBeNull();
  });

  it("R-SW-15 Harness off means no dispatch, no results and no QC", async () => {
    const { board, item, taskId } = await dispatched();
    groups.finish(taskId, "completed", "Off result.");
    await Effect.runPromise(board.setSettings({ enabled: false }));
    await Effect.runPromise(board.reconcile(GROUP));

    expect((await itemOf(board, item.id)).state).toBe("Active");
    expect((await activityOf(board, item.id)).some((entry) => entry.includes("Off result."))).toBe(false);
  });
});

describe("delete a work item and its sub-items", () => {
  it("deletes a Resolved item with its descendants, from any state", async () => {
    const board = await openBoard();
    await withRoles(board);
    const parent = task("Feature", "Resolved parent");
    store().transition(parent.id, "Active", "you");
    store().transition(parent.id, "Resolved", "you");
    const child = task("Task", "Child", { parentId: parent.id });
    const grandchild = task("Task", "Grandchild", { parentId: child.id });
    const sibling = task("Task", "Kept sibling");

    const deleted = await Effect.runPromise(board.deleteItem(parent.id));

    expect(deleted).toEqual({ itemId: null, item: null });
    expect(await Effect.runPromise(board.item(parent.id))).toBeNull();
    expect(await Effect.runPromise(board.item(child.id))).toBeNull();
    expect(await Effect.runPromise(board.item(grandchild.id))).toBeNull();
    expect(await Effect.runPromise(board.item(sibling.id))).not.toBeNull();
  });

  it("deletes a Closed item", async () => {
    const board = await openBoard();
    await withRoles(board);
    const item = task("Task", "Closed item");
    store().transition(item.id, "Active", "you");
    store().transition(item.id, "Resolved", "you");
    store().transition(item.id, "Closed", "you");

    await Effect.runPromise(board.deleteItem(item.id));

    expect(await Effect.runPromise(board.item(item.id))).toBeNull();
  });

  it("cancels the running task of the item and of a descendant, and the QC task", async () => {
    const board = await openBoard();
    await withRoles(board);
    const parent = task("Epic", "Running parent");
    store().transition(parent.id, "Active", "you");
    store().setDispatch(parent.id, "task-parent", null);
    store().setQcTask(parent.id, "task-qc");
    const child = task("Task", "Running child", { parentId: parent.id });
    store().transition(child.id, "Active", "you");
    store().setDispatch(child.id, "task-child", null);
    for (const id of ["task-parent", "task-child", "task-qc"]) {
      groups.known.set(id, {
        id,
        channelId: GROUP,
        state: "running",
        error: null,
        answer: null,
        requestMessageId: `request-${id}`,
        instruction: "",
        recipient: "bot-peer",
      });
    }

    await Effect.runPromise(board.deleteItem(parent.id));

    expect([...groups.cancelled].sort()).toEqual(["task-child", "task-parent", "task-qc"]);
  });

  it("refuses a missing item", async () => {
    const board = await openBoard();
    await withRoles(board);

    expect(await codeOf(board.deleteItem(9999))).toBe("error.slpc.missing");
  });

  it("refuses when the board is off", async () => {
    const board = await openBoard();
    await withRoles(board);
    const item = task("Task", "Off");
    await Effect.runPromise(board.setSettings({ enabled: false }));

    expect(await codeOf(board.deleteItem(item.id))).toBe("error.slpc.off");
  });
});

function make(type: SlpcType, title: string, assignee: string | null = null, acceptanceCriteria = "") {
  const item = store().create({ type, title, channelId: GROUP, acceptanceCriteria }, "you");
  if (assignee !== null) store().assign(item.id, { agentId: assignee }, "you");
  return item;
}

async function verdict(
  board: SlpcBoardHandle,
  id: number,
  result: "pass" | "fail",
  evidence: string,
  agent = "bot-qc",
) {
  return Effect.runPromise(board.applyAsAgent({ kind: "verdict", itemId: id, result, evidence }, bot(agent)));
}

async function finishRoot(board: SlpcBoardHandle, id: number, answer: string): Promise<void> {
  groups.finish(rootOf(id) ?? "", "completed", answer);
  await Effect.runPromise(board.reconcile(GROUP));
}

async function resolvedItem(type: SlpcType = "Task", assignee: string | null = null, criteria = "") {
  const board = await openBoard();
  await withRoles(board);
  const item = make(type, `Item ${type}`, assignee, criteria);
  await approveOne(board, item.id);
  await finishRoot(board, item.id, "done");
  return { board, item };
}

async function notesOf(board: SlpcBoardHandle, id: number): Promise<{ actor: string; detail: string }[]> {
  const detail = await Effect.runPromise(board.item(id));
  return detail?.activity.map((entry) => ({ actor: entry.actor, detail: entry.detail })) ?? [];
}

function countNotes(notes: { detail: string }[], prefix: string): number {
  return notes.filter((entry) => entry.detail.startsWith(prefix)).length;
}

describe("R-FLOW-01 verdict by the QC member", () => {
  it("R-FLOW-01 a QC bot records a pass on a Resolved item, and the system writes the note", async () => {
    const { board, item } = await resolvedItem();
    await verdict(board, item.id, "pass", "R-DONE-01 checked: PASS");
    const notes = await notesOf(board, item.id);

    expect(notes).toContainEqual({ actor: "BrewBot", detail: "qc pass: name-bot-qc: R-DONE-01 checked: PASS" });
  });

  it("R-FLOW-01 a bot that is not QC is refused with error.slpc.role", async () => {
    const { board, item } = await resolvedItem();
    expect(
      await codeOf(
        board.applyAsAgent({ kind: "verdict", itemId: item.id, result: "pass", evidence: "ok" }, bot("bot-lead")),
      ),
    ).toBe("error.slpc.role");
  });

  it("R-FLOW-01 the assignee cannot give a verdict on its own item", async () => {
    const { board, item } = await resolvedItem("Bug", "bot-qc");
    expect(
      await codeOf(
        board.applyAsAgent({ kind: "verdict", itemId: item.id, result: "pass", evidence: "ok" }, bot("bot-qc")),
      ),
    ).toBe("error.slpc.role");
  });

  it("R-FLOW-01 a verdict on an item that is not Resolved is refused with error.slpc.notResolved", async () => {
    const board = await openBoard();
    await withRoles(board);
    const item = make("Task", "Still working", "bot-peer");
    await approveOne(board, item.id);
    expect(await codeOf(verdictEffect(board, item.id))).toBe("error.slpc.notResolved");
  });

  it("R-FLOW-01 a verdict on an item that is not approved is refused with error.slpc.notApproved", async () => {
    const board = await openBoard();
    await withRoles(board);
    const item = make("Task", "Not approved");
    expect(await codeOf(board.apply({ kind: "verdict", itemId: item.id, result: "pass", evidence: "ok" }, "you"))).toBe(
      "error.slpc.notApproved",
    );
  });

  it("R-FLOW-01 an identical verdict of the same round changes nothing", async () => {
    const { board, item } = await resolvedItem();
    await verdict(board, item.id, "pass", "R-DONE-01 PASS");
    await verdict(board, item.id, "pass", "R-DONE-01 PASS");

    expect(countNotes(await notesOf(board, item.id), "qc pass: ")).toBe(1);
  });

  it("R-FLOW-01 a different second verdict of the same round is refused with error.slpc.verdict", async () => {
    const { board, item } = await resolvedItem();
    await verdict(board, item.id, "pass", "R-DONE-01 PASS");

    expect(await codeOf(verdictEffect(board, item.id, "fail"))).toBe("error.slpc.verdict");
  });

  it("R-FLOW-01 a person can record a verdict on a Resolved item", async () => {
    const { board, item } = await resolvedItem();
    await Effect.runPromise(
      board.apply({ kind: "verdict", itemId: item.id, result: "pass", evidence: "Checked by hand" }, "you"),
    );

    expect(await notesOf(board, item.id)).toContainEqual({ actor: "BrewBot", detail: "qc pass: you: Checked by hand" });
  });

  it("R-FLOW-01 a goal refuses a verdict with error.slpc.invalid", async () => {
    const board = await openBoard();
    await withRoles(board);
    const created = await Effect.runPromise(board.newGoal({ channelId: GROUP, title: "Goal" }, "you"));
    expect(
      await codeOf(board.apply({ kind: "verdict", itemId: created.itemId ?? 0, result: "pass", evidence: "x" }, "you")),
    ).toBe("error.slpc.invalid");
  });

  it("R-FLOW-01 a verdict with empty evidence is refused with error.slpc.invalid and writes nothing", async () => {
    const { board, item } = await resolvedItem();
    expect(await codeOf(verdictEffect(board, item.id, "pass", "   "))).toBe("error.slpc.invalid");
    expect(countNotes(await notesOf(board, item.id), "qc ")).toBe(0);
  });

  it("R-FLOW-01 a verdict is refused with error.slpc.invalid when the group is archived", async () => {
    const { board, item } = await resolvedItem();
    groups.groups.set(GROUP, { ...group(GROUP, "bot-lead", ["bot-lead", "bot-peer", "bot-qc"]), archived: true });
    expect(await codeOf(verdictEffect(board, item.id))).toBe("error.slpc.invalid");
  });
});

function verdictEffect(
  board: SlpcBoardHandle,
  id: number,
  result: "pass" | "fail" = "pass",
  evidence = "R-DONE-01 checked",
) {
  return board.applyAsAgent({ kind: "verdict", itemId: id, result, evidence }, bot("bot-qc"));
}

describe("R-FLOW-02 a fail starts a rework round", () => {
  it("R-FLOW-02 a fail on a Task moves it from Resolved to Active and opens one rework task for its assignee", async () => {
    const { board, item } = await resolvedItem();
    await verdict(board, item.id, "fail", "R-DONE-01 broke on empty input");

    expect((await itemOf(board, item.id)).state).toBe("Active");
    const peer = groups.tasksFor("bot-peer");
    expect(peer).toHaveLength(2);
    expect(peer[1]?.instruction).toContain("Rework round 2 of 3: QC failed the work: R-DONE-01 broke on empty input");
  });

  it("R-FLOW-02 the rework text carries the corrections recorded in this round", async () => {
    const { board, item } = await resolvedItem();
    await Effect.runPromise(
      board.applyAsAgent(
        {
          kind: "intervention",
          itemId: item.id,
          type: "correction",
          source: "reviewer",
          description: "Handle the empty list",
        },
        bot("bot-qc"),
      ),
    );
    await verdict(board, item.id, "fail", "R-DONE-01 broke");

    expect(groups.tasksFor("bot-peer")[1]?.instruction).toContain("Correction: Handle the empty list");
  });

  it("R-FLOW-02 a fail on a Bug goes Resolved to New and then to Active, the only moves the rules allow", async () => {
    const { board, item } = await resolvedItem("Bug", "bot-peer");
    await verdict(board, item.id, "fail", "R-DONE-01 broke");

    const detail = await Effect.runPromise(board.item(item.id));
    expect(detail?.activity.some((entry) => entry.oldState === "Resolved" && entry.newState === "New")).toBe(true);
    expect(detail?.item.state).toBe("Active");
    expect(groups.tasksFor("bot-peer")).toHaveLength(2);
  });

  it("R-FLOW-02 the next Resolved opens a new QC task, because the fail cleared the old QC link", async () => {
    const { board, item } = await resolvedItem();
    await Effect.runPromise(board.reconcile(GROUP));
    expect(groups.tasksFor("bot-qc")).toHaveLength(1);
    await verdict(board, item.id, "fail", "R-DONE-01 broke");
    expect(await itemOf(board, item.id)).toMatchObject({ qcTaskId: null });

    await finishRoot(board, item.id, "done again");

    expect(groups.tasksFor("bot-qc")).toHaveLength(2);
  });
});

describe("R-FLOW-03 three rounds, then a person decides", () => {
  it("R-FLOW-03 after the third round a fail opens no task: the item goes to Blocked with an escalation", async () => {
    const { board, item } = await resolvedItem();
    await verdict(board, item.id, "fail", "round 1 broke");
    await finishRoot(board, item.id, "done 2");
    await verdict(board, item.id, "fail", "round 2 broke");
    await finishRoot(board, item.id, "done 3");
    await verdict(board, item.id, "fail", "round 3 broke");

    expect((await itemOf(board, item.id)).state).toBe("Blocked");
    expect(groups.tasksFor("bot-peer")).toHaveLength(3);
    const detail = await Effect.runPromise(board.item(item.id));
    expect(detail?.interventions.map((entry) => [entry.type, entry.source])).toContainEqual(["escalation", "agent"]);
  });

  it("R-FLOW-02 a fail on a Testcase goes Resolved to Active, so no type is stranded after a fail", async () => {
    const { board, item } = await resolvedItem("Testcase", "bot-peer");
    await verdict(board, item.id, "fail", "step 2 does not match");

    expect((await itemOf(board, item.id)).state).toBe("Active");
    expect(groups.tasksFor("bot-peer")).toHaveLength(2);
  });
});

describe("R-RWK-01 a result that names no requirement ID comes back for form only", () => {
  it("R-RWK-01 a formal return repeats the round number, opens one rework task and no QC task", async () => {
    const board = await openBoard();
    await withRoles(board);
    const item = make("Task", "Two criteria", null, "R-DONE-01 first\nR-DONE-02 second");
    await approveOne(board, item.id);
    await finishRoot(board, item.id, "R-DONE-01 done");
    await Effect.runPromise(board.reconcile(GROUP));

    expect((await itemOf(board, item.id)).state).toBe("Active");
    expect(groups.tasksFor("bot-qc")).toHaveLength(0);
    expect(countNotes(await notesOf(board, item.id), "rework 1: ")).toBe(1);
    expect(countNotes(await notesOf(board, item.id), `rework 1: ${FORMAL_RETURN}`)).toBe(1);
    expect(groups.tasksFor("bot-peer")[1]?.instruction).toContain("R-DONE-02");
    expect(groups.tasksFor("bot-peer")[1]?.instruction).toContain("formal return");
  });

  it("R-RWK-01 two formal returns in a row burn no rework round, so round 3 stays open to content rework", async () => {
    const board = await openBoard();
    await withRoles(board);
    const item = make("Task", "Two criteria", null, "R-DONE-01 first\nR-DONE-02 second");
    await approveOne(board, item.id);
    for (const answer of ["R-DONE-01 done", "no ids again", "still no ids"]) {
      await finishRoot(board, item.id, answer);
      await Effect.runPromise(board.reconcile(GROUP));
    }

    expect(countNotes(await notesOf(board, item.id), "rework 1: ")).toBe(3);
    expect(countNotes(await notesOf(board, item.id), `rework 1: ${FORMAL_RETURN}`)).toBe(3);
    const stopped = (await activityOf(board, item.id)).some((entry) => entry.startsWith("Round 3 of 3 stopped"));
    expect(stopped).toBe(false);
  });

  it("R-RWK-01 a formal return burns no round: one formal plus two content fails still leaves round 3 open", async () => {
    const board = await openBoard();
    await withRoles(board);
    const item = make("Task", "Two criteria", null, "R-DONE-01 first\nR-DONE-02 second");
    await approveOne(board, item.id);
    await finishRoot(board, item.id, "no ids at all");
    await Effect.runPromise(board.reconcile(GROUP));
    await finishRoot(board, item.id, "R-DONE-01 first\nR-DONE-02 second");
    await Effect.runPromise(board.reconcile(GROUP));
    await verdict(board, item.id, "fail", "round 1 broke");
    await finishRoot(board, item.id, "R-DONE-01 first\nR-DONE-02 second");
    await Effect.runPromise(board.reconcile(GROUP));
    await verdict(board, item.id, "fail", "round 2 broke");
    await Effect.runPromise(board.reconcile(GROUP));

    // With the old behaviour the formal return consumed round 1, so the second content fail
    // escalated to Blocked. Now it only opens content rework round 3.
    expect((await itemOf(board, item.id)).state).toBe("Active");
    expect(countNotes(await notesOf(board, item.id), "rework 2: ")).toBe(1);
    expect(countNotes(await notesOf(board, item.id), "rework 3: ")).toBe(1);
    expect((await activityOf(board, item.id)).some((entry) => entry.startsWith("rework 3: formal"))).toBe(false);
  });

  it("R-RWK-01 three formal returns in a row stop the item for a person, and no further task opens", async () => {
    const board = await openBoard();
    await withRoles(board);
    const item = make("Task", "Two criteria", null, "R-DONE-01 first\nR-DONE-02 second");
    await approveOne(board, item.id);
    for (const answer of ["no ids 1", "no ids 2", "no ids 3"]) {
      await finishRoot(board, item.id, answer);
      await Effect.runPromise(board.reconcile(GROUP));
    }
    expect((await itemOf(board, item.id)).state).toBe("Active");
    await finishRoot(board, item.id, "no ids 4");
    await Effect.runPromise(board.reconcile(GROUP));

    const detail = await Effect.runPromise(board.item(item.id));
    expect((await itemOf(board, item.id)).state).toBe("Blocked");
    const stopped = (detail?.interventions ?? []).filter(
      (entry) => entry.type === "escalation" && entry.description.includes("form stop, not a content failure"),
    );
    expect(stopped).toHaveLength(1);
    expect(stopped[0]?.description).toContain("R-DONE-02");
    expect(groups.tasksFor("bot-peer")).toHaveLength(4); // one dispatch + one rework per formal return
    expect(countNotes(await notesOf(board, item.id), "rework 1: ")).toBe(3);
  });

  it("R-RWK-01 a person reopening after a form stop keeps round 1 and starts the count over", async () => {
    const board = await openBoard();
    await withRoles(board);
    const item = make("Task", "Two criteria", null, "R-DONE-01 first\nR-DONE-02 second");
    await approveOne(board, item.id);
    for (const answer of ["no ids 1", "no ids 2", "no ids 3"]) {
      await finishRoot(board, item.id, answer);
      await Effect.runPromise(board.reconcile(GROUP));
    }
    await finishRoot(board, item.id, "no ids 4");
    await Effect.runPromise(board.reconcile(GROUP));
    expect((await itemOf(board, item.id)).state).toBe("Blocked");

    await Effect.runPromise(board.apply({ kind: "transition", itemId: item.id, state: "Active" }, "you"));
    await finishRoot(board, item.id, "no ids again");
    await Effect.runPromise(board.reconcile(GROUP));

    expect((await itemOf(board, item.id)).state).toBe("Active");
    // reopening after a form stop keeps round 1, and the count starts over
    expect(countNotes(await notesOf(board, item.id), `rework 1: ${FORMAL_RETURN}`)).toBe(4);
    expect(countNotes(await notesOf(board, item.id), "rework 2: ")).toBe(0);
    const stops = ((await Effect.runPromise(board.item(item.id)))?.interventions ?? []).filter(
      (entry) => entry.type === "escalation" && entry.description.includes("form stop"),
    );
    expect(stops).toHaveLength(1);
  });

  async function formStop(board: SlpcBoardHandle, id: number): Promise<void> {
    for (const answer of ["no ids 1", "no ids 2", "no ids 3", "no ids 4"]) await finishRoot(board, id, answer);
    await Effect.runPromise(board.reconcile(GROUP));
    expect((await itemOf(board, id)).state).toBe("Blocked");
  }

  async function threeQcRoundsLeft(board: SlpcBoardHandle, id: number): Promise<void> {
    for (const round of [1, 2]) {
      await finishRoot(board, id, "R-DONE-01 first\nR-DONE-02 second");
      await Effect.runPromise(board.reconcile(GROUP));
      expect((await itemOf(board, id)).state).toBe("Resolved");
      await verdict(board, id, "fail", `round ${round} broke`);
      expect((await itemOf(board, id)).state).toBe("Active");
    }
    await finishRoot(board, id, "R-DONE-01 first\nR-DONE-02 second");
    await Effect.runPromise(board.reconcile(GROUP));
    await verdict(board, id, "fail", "round 3 broke");
    expect((await itemOf(board, id)).state).toBe("Blocked");
  }

  it("R-RWK-01 a note that a bot writes between two formal returns does not reset the count", async () => {
    const board = await openBoard();
    await withRoles(board);
    const item = make("Task", "Two criteria", null, "R-DONE-01 first\nR-DONE-02 second");
    await approveOne(board, item.id);
    for (const answer of ["no ids 1", "no ids 2", "no ids 3", "no ids 4"]) {
      await Effect.runPromise(
        board.applyAsAgent(
          { kind: "intervention", itemId: item.id, type: "correction", source: "agent", description: "I try again" },
          bot("bot-peer"),
        ),
      );
      await finishRoot(board, item.id, answer);
    }
    await Effect.runPromise(board.reconcile(GROUP));

    expect((await itemOf(board, item.id)).state).toBe("Blocked");
    const stops = ((await Effect.runPromise(board.item(item.id)))?.interventions ?? []).filter(
      (entry) => entry.type === "escalation" && entry.description.includes("form stop"),
    );
    expect(stops).toHaveLength(1);
    expect(groups.tasksFor("bot-peer")).toHaveLength(4);
  });

  it("R-RWK-01 a person reopening after a form stop keeps round 1 and all three QC rounds", async () => {
    const board = await openBoard();
    await withRoles(board);
    const item = make("Task", "Two criteria", null, "R-DONE-01 first\nR-DONE-02 second");
    await approveOne(board, item.id);
    await formStop(board, item.id);

    await Effect.runPromise(board.apply({ kind: "transition", itemId: item.id, state: "Active" }, "you"));
    expect(roundOf((await Effect.runPromise(board.item(item.id)))?.activity ?? [])).toBe(1);
    await threeQcRoundsLeft(board, item.id);
  });

  it("R-RWK-01 a person answering in the chat after a form stop keeps round 1 and all three QC rounds", async () => {
    const board = await openBoard();
    await withRoles(board);
    const item = make("Task", "Two criteria", null, "R-DONE-01 first\nR-DONE-02 second");
    await approveOne(board, item.id);
    await formStop(board, item.id);

    groups.answered = { taskId: "chat-1", text: `#${item.id} R-DONE-01 first R-DONE-02 second` };
    await Effect.runPromise(board.reconcile(GROUP));
    groups.answered = null;
    expect((await itemOf(board, item.id)).state).toBe("Resolved");
    expect(roundOf((await Effect.runPromise(board.item(item.id)))?.activity ?? [])).toBe(1);

    await verdict(board, item.id, "fail", "round 1 broke");
    await finishRoot(board, item.id, "R-DONE-01 first\nR-DONE-02 second");
    await Effect.runPromise(board.reconcile(GROUP));
    await verdict(board, item.id, "fail", "round 2 broke");
    expect((await itemOf(board, item.id)).state).toBe("Active");
    await finishRoot(board, item.id, "R-DONE-01 first\nR-DONE-02 second");
    await Effect.runPromise(board.reconcile(GROUP));
    await verdict(board, item.id, "fail", "round 3 broke");
    expect((await itemOf(board, item.id)).state).toBe("Blocked");
  });

  it("R-RWK-01 a missing ID at content round 3 of 3 still gets a formal return, not a stop", async () => {
    const board = await openBoard();
    await withRoles(board);
    const item = make("Task", "Two criteria", null, "R-DONE-01 first\nR-DONE-02 second");
    await approveOne(board, item.id);
    await finishRoot(board, item.id, "R-DONE-01 first\nR-DONE-02 second");
    await Effect.runPromise(board.reconcile(GROUP));
    await verdict(board, item.id, "fail", "round 1 broke");
    await finishRoot(board, item.id, "R-DONE-01 first\nR-DONE-02 second");
    await Effect.runPromise(board.reconcile(GROUP));
    await verdict(board, item.id, "fail", "round 2 broke");
    await finishRoot(board, item.id, "no ids at all");
    await Effect.runPromise(board.reconcile(GROUP));

    expect((await itemOf(board, item.id)).state).toBe("Active");
    expect(countNotes(await notesOf(board, item.id), `rework 3: ${FORMAL_RETURN}`)).toBe(1);
    expect(
      (await Effect.runPromise(board.item(item.id)))?.interventions.some(
        (entry) => entry.type === "escalation" && entry.description.includes("form stop"),
      ) ?? false,
    ).toBe(false);
  });
});

describe("R-FLOW-04 requirement ID parsing", () => {
  it("R-FLOW-04 R-DONE-1 is not found in an answer that names R-DONE-10", async () => {
    const board = await openBoard();
    await withRoles(board);
    const item = make("Task", "Whole ids", null, "R-DONE-1 one");
    await approveOne(board, item.id);
    await finishRoot(board, item.id, "R-DONE-10 done");

    expect((await itemOf(board, item.id)).state).toBe("Active");
  });

  it("R-FLOW-04 an item without requirement IDs keeps the old behaviour: its result moves it to Resolved", async () => {
    const { item, board } = await resolvedItem("Task", null, "The export works");

    expect((await itemOf(board, item.id)).state).toBe("Resolved");
  });
});

describe("R-FLOW-05 the lead closes a passed item", () => {
  it("R-FLOW-05 a pass opens one task for the channel lead, with the QC evidence and the close instruction", async () => {
    const { board, item } = await resolvedItem();
    await verdict(board, item.id, "pass", "R-DONE-01 checked: PASS");

    const lead = groups.tasksFor("bot-lead");
    expect(lead).toHaveLength(1);
    expect(lead[0]?.instruction).toContain("QC passed it: R-DONE-01 checked: PASS");
    expect(lead[0]?.instruction).toContain("slpc_transition");
  });

  it("R-FLOW-05 a second reconcile opens no second lead task", async () => {
    const { board, item } = await resolvedItem();
    await verdict(board, item.id, "pass", "R-DONE-01 PASS");
    await Effect.runPromise(board.reconcile(GROUP));

    expect(groups.tasksFor("bot-lead")).toHaveLength(1);
  });

  it("R-FLOW-05 without a lead in the channel no task is opened and the item waits for a person", async () => {
    const { board, item } = await resolvedItem();
    await setRole(board, "bot-lead", null);
    await verdict(board, item.id, "pass", "R-DONE-01 PASS");

    expect(groups.tasksFor("bot-lead")).toHaveLength(0);
    expect((await itemOf(board, item.id)).state).toBe("Resolved");
  });
});

describe("R-FLOW-06 a lead or a person sends a Resolved item back", () => {
  it("R-FLOW-06 a lead that moves a Resolved item to Active starts one rework round for the assignee", async () => {
    const { board, item } = await resolvedItem();
    await Effect.runPromise(
      board.applyAsAgent({ kind: "transition", itemId: item.id, state: "Active" }, bot("bot-lead")),
    );

    expect((await itemOf(board, item.id)).state).toBe("Active");
    const peer = groups.tasksFor("bot-peer");
    expect(peer).toHaveLength(2);
    expect(peer[1]?.instruction).toContain("Sent back to Active by name-bot-lead.");
  });

  it("R-FLOW-06 a person who sends it back starts a rework round too", async () => {
    const { board, item } = await resolvedItem();
    await Effect.runPromise(board.apply({ kind: "transition", itemId: item.id, state: "Active" }, "you"));

    expect(groups.tasksFor("bot-peer")).toHaveLength(2);
  });
});

describe("R-FLOW-07 a bot closes only what QC passed", () => {
  it("R-FLOW-07 a bot lead cannot close a Resolved item that QC has not passed", async () => {
    const { board, item } = await resolvedItem();
    expect(
      await codeOf(board.applyAsAgent({ kind: "transition", itemId: item.id, state: "Closed" }, bot("bot-lead"))),
    ).toBe("error.slpc.notVerified");
  });

  it("R-FLOW-07 a bot lead can close the item after QC passed it", async () => {
    const { board, item } = await resolvedItem();
    await verdict(board, item.id, "pass", "R-DONE-01 PASS");
    await Effect.runPromise(
      board.applyAsAgent({ kind: "transition", itemId: item.id, state: "Closed" }, bot("bot-lead")),
    );

    expect((await itemOf(board, item.id)).state).toBe("Closed");
  });

  it("R-FLOW-07 a person can close an item that QC has not passed", async () => {
    const { board, item } = await resolvedItem();
    await Effect.runPromise(board.apply({ kind: "transition", itemId: item.id, state: "Closed" }, "you"));

    expect((await itemOf(board, item.id)).state).toBe("Closed");
  });

  it("R-FLOW-07 a channel with no QC member other than the assignee does not need a pass", async () => {
    const { board, item } = await resolvedItem();
    await setRole(board, "bot-qc", null);
    await Effect.runPromise(
      board.applyAsAgent({ kind: "transition", itemId: item.id, state: "Closed" }, bot("bot-lead")),
    );

    expect((await itemOf(board, item.id)).state).toBe("Closed");
  });
});

describe("R-FLOW-08 a goal ends when its children end", () => {
  it("R-FLOW-08 a goal is resolved once, with a note, when every child is closed or removed and one is closed", async () => {
    const board = await openBoard();
    await withRoles(board);
    const goal = await Effect.runPromise(board.newGoal({ channelId: GROUP, title: "Goal" }, "you"));
    const goalId = goal.itemId ?? 0;
    const first = store().create(
      { type: "Task", title: "First", channelId: GROUP, parentId: goalId, acceptanceCriteria: "" },
      "you",
    );
    const second = store().create({ type: "Task", title: "Second", channelId: GROUP, parentId: goalId }, "you");
    await approveOne(board, first.id);
    await finishRoot(board, first.id, "done");
    await verdict(board, first.id, "pass", "PASS");
    await Effect.runPromise(
      board.applyAsAgent({ kind: "transition", itemId: first.id, state: "Closed" }, bot("bot-lead")),
    );
    await Effect.runPromise(board.dropItem(second.id, "you"));
    await Effect.runPromise(board.reconcile(GROUP));

    expect((await itemOf(board, goalId)).state).toBe("Resolved");
    expect(countNotes(await notesOf(board, goalId), "every child item")).toBe(1);
  });

  it("R-FLOW-08 a goal with an open child is not resolved", async () => {
    const board = await openBoard();
    await withRoles(board);
    const goal = await Effect.runPromise(board.newGoal({ channelId: GROUP, title: "Goal" }, "you"));
    const goalId = goal.itemId ?? 0;
    store().create({ type: "Task", title: "Open", channelId: GROUP, parentId: goalId }, "you");
    const done = store().create({ type: "Task", title: "Done", channelId: GROUP, parentId: goalId }, "you");
    await Effect.runPromise(board.dropItem(done.id, "you"));

    expect((await itemOf(board, goalId)).state).toBe("Active");
  });

  it("R-FLOW-08 a goal whose children are all removed is not resolved", async () => {
    const board = await openBoard();
    await withRoles(board);
    const goal = await Effect.runPromise(board.newGoal({ channelId: GROUP, title: "Goal" }, "you"));
    const goalId = goal.itemId ?? 0;
    const only = store().create({ type: "Task", title: "Only", channelId: GROUP, parentId: goalId }, "you");
    await Effect.runPromise(board.dropItem(only.id, "you"));

    expect((await itemOf(board, goalId)).state).toBe("Active");
  });
});

describe("R-FLOW-09 a QC task that ends without a verdict", () => {
  it("R-FLOW-09 a QC task that ends without a verdict writes one note, opens no task, and the item stays Resolved", async () => {
    const { board, item } = await resolvedItem();
    await Effect.runPromise(board.reconcile(GROUP));
    const qc = groups.tasksFor("bot-qc")[0];
    groups.finish(qc?.id ?? "", "completed", "looks fine");
    await Effect.runPromise(board.reconcile(GROUP));
    await Effect.runPromise(board.reconcile(GROUP));

    expect(countNotes(await notesOf(board, item.id), "qc no verdict: ")).toBe(1);
    expect(groups.tasksFor("bot-qc")).toHaveLength(1);
    expect((await itemOf(board, item.id)).state).toBe("Resolved");
  });
});

describe("R-FLOW-10 idempotent across reconcile and restart", () => {
  it("R-FLOW-10 a restart after a fail opens one rework task and writes one rework note", async () => {
    const { board, item } = await resolvedItem();
    await verdict(board, item.id, "fail", "R-DONE-01 broke");
    const restarted = await openBoard();
    await Effect.runPromise(restarted.reconcile(GROUP));
    await Effect.runPromise(restarted.reconcile(GROUP));

    expect(groups.tasksFor("bot-peer")).toHaveLength(2);
    expect(countNotes(await notesOf(board, item.id), "rework ")).toBe(1);
  });
});

describe("R-FLOW-10 a crash between opening a task and linking it", () => {
  it("R-FLOW-10 a crash after the rework task opened but before its link was written opens no second task", async () => {
    const { board, item } = await resolvedItem();
    await verdict(board, item.id, "fail", "R-DONE-01 broke");
    db.prepare("UPDATE slpc_work_items SET root_task_id = NULL WHERE id = ?").run(item.id);
    await Effect.runPromise(board.reconcile(GROUP));

    expect(groups.tasksFor("bot-peer")).toHaveLength(2);
    expect(rootOf(item.id)).toBe(groups.tasksFor("bot-peer")[1]?.id ?? null);
  });
});

describe("R-FLOW-11 the review of an item", () => {
  it("R-FLOW-11 an approved Task that is Resolved and passed reports stage lead, round 1 and the covered requirements", async () => {
    const board = await openBoard();
    await withRoles(board);
    const item = make("Task", "Reviewed", null, "R-DONE-01 first\nR-DONE-02 second");
    await approveOne(board, item.id);
    await finishRoot(board, item.id, "R-DONE-01 and R-DONE-02 are done");
    await verdict(board, item.id, "pass", "PASS");
    const detail = await Effect.runPromise(board.item(item.id));

    expect(detail?.review).toMatchObject({ stage: "lead", round: 1, maxRounds: 3, verdict: "pass" });
    expect(detail?.review?.requirements.map((entry) => [entry.id, entry.covered])).toEqual([
      ["R-DONE-01", true],
      ["R-DONE-02", true],
    ]);
  });

  it("R-FLOW-11 an item before approval reports stage approve, and an item with no channel reports no review", async () => {
    const board = await openBoard();
    await withRoles(board);
    const waiting = make("Task", "Waiting");
    const loose = store().create({ type: "Task", title: "Loose" }, "you");

    expect((await Effect.runPromise(board.item(waiting.id)))?.review?.stage).toBe("approve");
    expect((await Effect.runPromise(board.item(loose.id)))?.review).toBeUndefined();
  });

  it("R-FLOW-11 a goal reports no review", async () => {
    const board = await openBoard();
    await withRoles(board);
    const goal = await Effect.runPromise(board.newGoal({ channelId: GROUP, title: "Goal" }, "you"));

    expect((await Effect.runPromise(board.item(goal.itemId ?? 0)))?.review).toBeUndefined();
  });
});

describe("R-FLOW-08 end to end", () => {
  it("R-FLOW-08 end to end: a goal, two children, one passes first, one fails twice then passes, the lead closes both, the goal is Resolved", async () => {
    const board = await openBoard();
    await withRoles(board);
    const goal = await Effect.runPromise(board.newGoal({ channelId: GROUP, title: "Demo goal" }, "you"));
    const goalId = goal.itemId ?? 0;
    const a = store().create(
      { type: "Task", title: "Child A", channelId: GROUP, parentId: goalId, acceptanceCriteria: "R-E2E-01 first" },
      "you",
    );
    const b = store().create(
      { type: "Task", title: "Child B", channelId: GROUP, parentId: goalId, acceptanceCriteria: "R-E2E-02 second" },
      "you",
    );
    await approveOne(board, a.id);
    await approveOne(board, b.id);

    await finishRoot(board, a.id, "R-E2E-01 PASS");
    await finishRoot(board, b.id, "R-E2E-02 done");
    await verdict(board, a.id, "pass", "R-E2E-01 PASS");
    await verdict(board, b.id, "fail", "R-E2E-02 wrong");
    await finishRoot(board, b.id, "R-E2E-02 done again");
    await verdict(board, b.id, "fail", "R-E2E-02 still wrong");
    await finishRoot(board, b.id, "R-E2E-02 done third");
    await verdict(board, b.id, "pass", "R-E2E-02 PASS");
    await Effect.runPromise(board.applyAsAgent({ kind: "transition", itemId: a.id, state: "Closed" }, bot("bot-lead")));
    await Effect.runPromise(board.applyAsAgent({ kind: "transition", itemId: b.id, state: "Closed" }, bot("bot-lead")));
    await Effect.runPromise(board.reconcile(GROUP));

    expect((await itemOf(board, a.id)).state).toBe("Closed");
    expect((await itemOf(board, b.id)).state).toBe("Closed");
    expect((await itemOf(board, goalId)).state).toBe("Resolved");
    expect(groups.tasksFor("bot-peer")).toHaveLength(4);
    expect(groups.tasksFor("bot-lead")).toHaveLength(3);
    const detail = await Effect.runPromise(board.item(b.id));
    expect(detail?.interventions.some((entry) => entry.type === "escalation")).toBe(false);
  });
});

describe("R-FLOW-02 the rework round and the approved Bug", () => {
  it("R-FLOW-02 a fail by a person says that the person sent the work back", async () => {
    const { board, item } = await resolvedItem();
    await Effect.runPromise(
      board.apply({ kind: "verdict", itemId: item.id, result: "fail", evidence: "R-DONE-01 broke" }, "you"),
    );

    expect(groups.tasksFor("bot-peer")[1]?.instruction).toContain(
      "Rework round 2 of 3: you sent the work back: R-DONE-01 broke",
    );
    expect(await notesOf(board, item.id)).toContainEqual({ actor: "BrewBot", detail: "qc fail: you: R-DONE-01 broke" });
  });

  it("R-FLOW-02 the rework task's operation id names the activity id of its rework note", async () => {
    const { board, item } = await resolvedItem();
    await verdict(board, item.id, "fail", "R-DONE-01 broke");
    const detail = await Effect.runPromise(board.item(item.id));
    const note = detail?.activity.filter((entry) => entry.detail.startsWith("rework ")).at(-1);

    expect(note).toBeDefined();
    expect([...groups.opened.keys()]).toContain(`slpc-rework:${item.id}:${note?.id}`);
  });

  it("R-FLOW-02 an approved Bug without an assignee goes to the first peer, and QC verifies it", async () => {
    const board = await openBoard();
    await withRoles(board);
    const bug = make("Bug", "Peer bug");
    await approveOne(board, bug.id);

    expect(groups.tasksFor("bot-peer")).toHaveLength(1);
    expect(groups.tasksFor("bot-qc")).toHaveLength(0);
    await finishRoot(board, bug.id, "Fixed.");

    expect((await itemOf(board, bug.id)).assigneeAgentId).toBe("bot-peer");
    expect(groups.tasksFor("bot-qc")).toHaveLength(1);
  });
});

describe("R-FLOW-02 a person's fail in the last round", () => {
  it("R-FLOW-02 a person's fail in the last round starts again at round 1 and is not escalated", async () => {
    const { board, item } = await resolvedItem();
    await verdict(board, item.id, "fail", "round 1 broke");
    await finishRoot(board, item.id, "done 2");
    await verdict(board, item.id, "fail", "round 2 broke");
    await finishRoot(board, item.id, "done 3");
    await Effect.runPromise(
      board.apply({ kind: "verdict", itemId: item.id, result: "fail", evidence: "round 3 broke" }, "you"),
    );

    expect((await itemOf(board, item.id)).state).toBe("Active");
    expect(groups.tasksFor("bot-peer")[3]?.instruction).toContain(
      "Rework round 1 of 3: you sent the work back: round 3 broke",
    );
    expect(countNotes(await notesOf(board, item.id), "rework 1: ")).toBe(1);
    const detail = await Effect.runPromise(board.item(item.id));
    expect(detail?.interventions.some((entry) => entry.type === "escalation")).toBe(false);
  });
});

describe("R-FLOW-03 a person continues an escalated item", () => {
  it("R-FLOW-03 a person moves an escalated item back to Active and one new peer task opens with the continue reason", async () => {
    const { board, item } = await resolvedItem();
    await verdict(board, item.id, "fail", "round 1 broke");
    await finishRoot(board, item.id, "done 2");
    await verdict(board, item.id, "fail", "round 2 broke");
    await finishRoot(board, item.id, "done 3");
    await verdict(board, item.id, "fail", "round 3 broke");
    expect((await itemOf(board, item.id)).state).toBe("Blocked");

    await Effect.runPromise(board.apply({ kind: "transition", itemId: item.id, state: "Active" }, "you"));

    expect((await itemOf(board, item.id)).state).toBe("Active");
    const peer = groups.tasksFor("bot-peer");
    expect(peer).toHaveLength(4);
    expect(peer[3]?.instruction).toContain("Continued by you.");
  });

  it("R-FLOW-03 a person's move to Active while the linked task is still open opens nothing", async () => {
    const board = await openBoard();
    await withRoles(board);
    const item = make("Task", "Still running", "bot-peer");
    await approveOne(board, item.id);
    await Effect.runPromise(board.apply({ kind: "transition", itemId: item.id, state: "Blocked" }, "you"));
    await Effect.runPromise(board.apply({ kind: "transition", itemId: item.id, state: "Active" }, "you"));

    expect(groups.tasksFor("bot-peer")).toHaveLength(1);
  });
});

describe("R-FLOW-06 a bot cannot continue an ended task, and the last round escalates", () => {
  async function failedTask() {
    const board = await openBoard();
    await withRoles(board);
    const item = make("Task", "Failed task", "bot-peer");
    await approveOne(board, item.id);
    groups.finish(rootOf(item.id) ?? "", "failed", "tool crashed");
    await Effect.runPromise(board.reconcile(GROUP));
    return { board, item };
  }

  async function thirdRound() {
    const { board, item } = await resolvedItem();
    await verdict(board, item.id, "fail", "round 1 broke");
    await finishRoot(board, item.id, "done 2");
    await verdict(board, item.id, "fail", "round 2 broke");
    await finishRoot(board, item.id, "done 3");
    return { board, item };
  }

  it("R-FLOW-06 a bot cannot move a Blocked item back to Active once its task ended: error.slpc.needsPerson", async () => {
    const { board, item } = await failedTask();
    expect((await itemOf(board, item.id)).state).toBe("Blocked");

    expect(
      await codeOf(board.applyAsAgent({ kind: "transition", itemId: item.id, state: "Active" }, bot("bot-lead"))),
    ).toBe("error.slpc.needsPerson");
    expect(groups.tasksFor("bot-peer")).toHaveLength(1);
  });

  it("R-FLOW-06 a bot may move a Blocked item back to Active while its task is still open", async () => {
    const board = await openBoard();
    await withRoles(board);
    const item = make("Task", "Open task", "bot-peer");
    await approveOne(board, item.id);
    await Effect.runPromise(board.apply({ kind: "transition", itemId: item.id, state: "Blocked" }, "you"));
    await Effect.runPromise(
      board.applyAsAgent({ kind: "transition", itemId: item.id, state: "Active" }, bot("bot-lead")),
    );

    expect((await itemOf(board, item.id)).state).toBe("Active");
    expect(groups.tasksFor("bot-peer")).toHaveLength(1);
  });

  it("R-FLOW-06 a lead's send-back in the last round escalates the item to Blocked and opens no task", async () => {
    const { board, item } = await thirdRound();
    await Effect.runPromise(
      board.applyAsAgent({ kind: "transition", itemId: item.id, state: "Active" }, bot("bot-lead")),
    );

    expect((await itemOf(board, item.id)).state).toBe("Blocked");
    expect(groups.tasksFor("bot-peer")).toHaveLength(3);
    const detail = await Effect.runPromise(board.item(item.id));
    expect(detail?.interventions.some((entry) => entry.type === "escalation")).toBe(true);
  });

  it("R-FLOW-06 a person's send-back in the last round starts another rework round and is not escalated", async () => {
    const { board, item } = await thirdRound();
    await Effect.runPromise(board.apply({ kind: "transition", itemId: item.id, state: "Active" }, "you"));

    expect((await itemOf(board, item.id)).state).toBe("Active");
    const peer = groups.tasksFor("bot-peer");
    expect(peer).toHaveLength(4);
    expect(peer[3]?.instruction).toContain("Rework round 1 of 3: Sent back to Active by you.");
    const detail = await Effect.runPromise(board.item(item.id));
    expect(detail?.interventions.some((entry) => entry.type === "escalation")).toBe(false);
  });

  it("R-FLOW-06 a person who sends a Resolved item back cancels the QC task that is still open", async () => {
    const { board, item } = await resolvedItem();
    const qc = groups.tasksFor("bot-qc")[0]?.id ?? "";
    await Effect.runPromise(board.apply({ kind: "transition", itemId: item.id, state: "Active" }, "you"));

    expect(groups.cancelled).toContain(qc);
    expect(await itemOf(board, item.id)).toMatchObject({ qcTaskId: null });
  });

  it("R-FLOW-11 a new round starts with no reported requirement, and the text does not repeat the ID", async () => {
    const board = await openBoard();
    await withRoles(board);
    const item = make("Task", "Two rounds", null, "- R-DONE-01: the file exists");
    await approveOne(board, item.id);
    await finishRoot(board, item.id, "R-DONE-01 done");
    const requirements = async () => (await Effect.runPromise(board.item(item.id)))?.review?.requirements;
    expect(await requirements()).toEqual([{ id: "R-DONE-01", text: "the file exists", covered: true }]);

    await verdict(board, item.id, "fail", "it does not");
    expect(await requirements()).toEqual([{ id: "R-DONE-01", text: "the file exists", covered: false }]);
  });

  it("R-FLOW-06 a person's verdict cancels the QC task that is still open", async () => {
    const { board, item } = await resolvedItem();
    const qc = groups.tasksFor("bot-qc")[0]?.id ?? "";
    await Effect.runPromise(board.apply({ kind: "verdict", itemId: item.id, result: "fail", evidence: "no" }, "you"));

    expect(groups.cancelled).toContain(qc);
  });

  it("R-FLOW-03 a person who continues an escalated item passes the QC evidence on to the peer", async () => {
    const { board, item } = await thirdRound();
    await verdict(board, item.id, "fail", "the header is missing");
    await Effect.runPromise(board.apply({ kind: "transition", itemId: item.id, state: "Active" }, "you"));

    expect(groups.tasksFor("bot-peer").at(-1)?.instruction).toContain(
      "Rework round 1 of 3: Continued by you. QC fail: the header is missing",
    );
  });

  it("R-FLOW-06 the QC bot that passed the item keeps its QC task when a person closes it", async () => {
    const { board, item } = await resolvedItem();
    const qc = groups.tasksFor("bot-qc")[0]?.id ?? "";
    await verdict(board, item.id, "pass", "checked");
    await Effect.runPromise(board.apply({ kind: "transition", itemId: item.id, state: "Closed" }, "you"));

    expect((await itemOf(board, item.id)).state).toBe("Closed");
    expect(groups.cancelled).not.toContain(qc);
  });
});

describe("R-FLOW-04 the full answer is checked, not the recorded cut", () => {
  it("R-FLOW-04 a result over 2,000 characters that names its ID after the cut is accepted and shows as covered", async () => {
    const board = await openBoard();
    await withRoles(board);
    const item = make("Task", "Long answer", null, "R-LONG-01 the long one");
    await approveOne(board, item.id);
    await finishRoot(board, item.id, `${"x".repeat(2500)} R-LONG-01 done`);

    const detail = await Effect.runPromise(board.item(item.id));
    expect(detail?.item.state).toBe("Resolved");
    expect(detail?.review?.requirements).toEqual([expect.objectContaining({ id: "R-LONG-01", covered: true })]);
  });
});

describe("R-FLOW-05 a lead who left the group gets no task", () => {
  it("R-FLOW-05 a pass whose lead role belongs to a bot that left the group opens no lead task", async () => {
    const { board, item } = await resolvedItem();
    groups.groups.set(GROUP, group(GROUP, null, ["bot-peer", "bot-qc"]));
    await verdict(board, item.id, "pass", "R-DONE-01 PASS");

    expect(groups.tasksFor("bot-lead")).toHaveLength(0);
  });
});

describe("R-FLOW-08 end to end with escalation", () => {
  it("R-FLOW-08 end to end with escalation: a third fail blocks a child, a person moves it to Active, one new peer task passes, the lead closes both, the goal is Resolved", async () => {
    const board = await openBoard();
    await withRoles(board);
    const goal = await Effect.runPromise(board.newGoal({ channelId: GROUP, title: "Escalation goal" }, "you"));
    const goalId = goal.itemId ?? 0;
    const a = store().create(
      { type: "Task", title: "Child A", channelId: GROUP, parentId: goalId, acceptanceCriteria: "R-ESC-01 first" },
      "you",
    );
    const b = store().create(
      { type: "Task", title: "Child B", channelId: GROUP, parentId: goalId, acceptanceCriteria: "R-ESC-02 second" },
      "you",
    );
    await approveOne(board, a.id);
    await approveOne(board, b.id);
    await finishRoot(board, a.id, "R-ESC-01 PASS");
    await finishRoot(board, b.id, "R-ESC-02 done");
    await verdict(board, a.id, "pass", "R-ESC-01 PASS");
    await verdict(board, b.id, "fail", "R-ESC-02 wrong");
    await finishRoot(board, b.id, "R-ESC-02 again");
    await verdict(board, b.id, "fail", "R-ESC-02 still wrong");
    await finishRoot(board, b.id, "R-ESC-02 third");
    await verdict(board, b.id, "fail", "R-ESC-02 third wrong");

    expect((await itemOf(board, b.id)).state).toBe("Blocked");
    expect((await Effect.runPromise(board.item(b.id)))?.interventions.map((entry) => entry.type)).toContain(
      "escalation",
    );

    await Effect.runPromise(board.apply({ kind: "transition", itemId: b.id, state: "Active" }, "you"));
    expect(groups.tasksFor("bot-peer")).toHaveLength(5);

    await finishRoot(board, b.id, "R-ESC-02 fourth");
    await verdict(board, b.id, "pass", "R-ESC-02 PASS");
    await Effect.runPromise(board.applyAsAgent({ kind: "transition", itemId: a.id, state: "Closed" }, bot("bot-lead")));
    await Effect.runPromise(board.applyAsAgent({ kind: "transition", itemId: b.id, state: "Closed" }, bot("bot-lead")));
    await Effect.runPromise(board.reconcile(GROUP));

    expect((await itemOf(board, a.id)).state).toBe("Closed");
    expect((await itemOf(board, b.id)).state).toBe("Closed");
    expect((await itemOf(board, goalId)).state).toBe("Resolved");
    expect(groups.tasksFor("bot-peer")).toHaveLength(5);
    expect(groups.tasksFor("bot-lead")).toHaveLength(3);
  });
});

describe("an item with child items", () => {
  async function parentAndChild() {
    const board = await openBoard();
    await withRoles(board);
    const parent = make("Task", "Parent", "bot-peer", "R-PARENT-01 the whole works");
    const child = store().create({ type: "Task", title: "Child", channelId: GROUP, parentId: parent.id }, "you");
    await approveOne(board, parent.id);
    await approveOne(board, child.id);
    return { board, parent, child };
  }

  it("waits for its children: no QC task and no lost round, then one new task finishes it", async () => {
    const { board, parent, child } = await parentAndChild();
    await finishRoot(board, parent.id, "waiting for the child");
    await Effect.runPromise(board.reconcile(GROUP));

    expect((await itemOf(board, parent.id)).state).toBe("Active");
    expect(groups.tasksFor("bot-qc")).toHaveLength(0);
    expect(countNotes(await notesOf(board, parent.id), "waits for its child items: ")).toBe(1);

    await finishRoot(board, child.id, "done");
    await verdict(board, child.id, "pass", "checked");
    await Effect.runPromise(
      board.applyAsAgent({ kind: "transition", itemId: child.id, state: "Closed" }, bot("bot-lead")),
    );
    await Effect.runPromise(board.reconcile(GROUP));

    const last = groups.tasksFor("bot-peer").at(-1);
    expect(groups.tasksFor("bot-peer")).toHaveLength(3);
    expect(last?.instruction).toContain("Rework round 1 of 3: The child items are finished.");

    await finishRoot(board, parent.id, "R-PARENT-01 checked");
    expect((await itemOf(board, parent.id)).state).toBe("Resolved");
  });

  it("continues when the last open child is deleted", async () => {
    const { board, parent, child } = await parentAndChild();
    await finishRoot(board, parent.id, "waiting for the child");
    await Effect.runPromise(board.deleteItem(child.id));

    expect(groups.tasksFor("bot-peer").at(-1)?.instruction).toContain("The child items are finished.");
  });

  it("refuses a bot that resolves it too early, and lets a person decide", async () => {
    const { board, parent } = await parentAndChild();
    const resolve = { kind: "transition", itemId: parent.id, state: "Resolved" } as const;

    expect(await codeOf(board.applyAsAgent(resolve, bot("bot-lead")))).toBe("error.slpc.openChildren");
    expect((await itemOf(board, parent.id)).state).toBe("Active");
    await Effect.runPromise(board.apply(resolve, "you"));
    expect((await itemOf(board, parent.id)).state).toBe("Resolved");
  });
});

describe("auto accept of a channel", () => {
  const create = (board: SlpcBoardHandle, title: string, caller: SlpcAgentCaller, parentId?: number) =>
    Effect.runPromise(
      board.applyAsAgent(
        { kind: "create", type: "Task", title, ...(parentId === undefined ? {} : { parentId }) },
        caller,
      ),
    );
  const turnOn = (board: SlpcBoardHandle) =>
    Effect.runPromise(board.setSettings({ enabled: true, autoAcceptChannels: [GROUP] }));

  const openProjectBoard = async (routed: string[], planned: string[] = [], returned: string[] = []) => {
    const board = await Effect.runPromise(
      createSlpcBoard({
        database: { connection: db },
        changed: () => {},
        now: () => new Date(Date.UTC(2026, 11, 23, 12, 0, tick++)),
        group: groups,
        projects: {
          owns: (channelId) => channelId === GROUP,
          planned: () => new Set(planned),
          route: (_channelId, itemId) => {
            routed.push(itemId);
          },
          stopItem: async () => {},
          returnUnstarted: (channelId) => {
            returned.push(channelId);
          },
        },
        onError: (error) => {
          throw error;
        },
      }),
    );
    boards.push(board);
    await Effect.runPromise(board.setSettings({ enabled: true }));
    await withRoles(board);
    return board;
  };

  it("a time without a person approves planned tasks until it ends, then returns the ones not started", async () => {
    const planned: string[] = [];
    const returned: string[] = [];
    const board = await openProjectBoard([], planned, returned);
    const plan = await create(board, "Planned task", bot("bot-lead"));
    planned.push(String(plan.itemId));
    const autopilot = (until: Record<string, string>) =>
      Effect.runPromise(board.setSettings({ enabled: true, autopilotUntil: until }));

    await autopilot({ [GROUP]: "2026-12-23T11:00:00.000Z" });
    expect((await itemOf(board, plan.itemId ?? 0)).approvedAt).toBeNull();
    await autopilot({ [GROUP]: "2026-12-23T20:00:00.000Z" });
    expect((await itemOf(board, plan.itemId ?? 0)).approvedAt).not.toBeNull();
    expect(returned).toEqual([]);
    await autopilot({});
    expect(returned).toEqual([GROUP]);
  });

  it("in a project channel, a task a bot creates is not approved with the switch on", async () => {
    const routed: string[] = [];
    const board = await openProjectBoard(routed);
    await turnOn(board);

    const { itemId } = await create(board, "Bot task", bot("bot-lead"));

    expect((await itemOf(board, itemId ?? 0)).approvedAt).toBeNull();
    expect(routed).toEqual([]);
  });

  it("in a project channel, switching on approves only the planned tasks, not the older backlog", async () => {
    const planned: string[] = [];
    const board = await openProjectBoard([], planned);
    const backlog = await create(board, "Old backlog", bot("bot-lead"));
    const plan = await create(board, "Planned task", bot("bot-lead"));
    planned.push(String(plan.itemId));

    await turnOn(board);

    expect((await itemOf(board, backlog.itemId ?? 0)).approvedAt).toBeNull();
    expect((await itemOf(board, plan.itemId ?? 0)).approvedAt).not.toBeNull();
  });

  it("a project without an SLPC team gives a goal to its main bot, also when it has a chief", async () => {
    const routed: string[] = [];
    const board = await openProjectBoard(routed);
    db.prepare("DELETE FROM slpc_channel_roles WHERE channel_id = ?").run(GROUP);
    groups.groups.set(GROUP, group(GROUP, "bot-lead", ["bot-lead", "bot-peer"]));

    const first = await Effect.runPromise(board.newGoal({ channelId: GROUP, title: "Plain project" }, "you"));
    await Effect.runPromise(board.setRole({ channelId: GROUP, agentId: "bot-peer", role: "chief" }));
    const second = await Effect.runPromise(board.newGoal({ channelId: GROUP, title: "With a chief" }, "you"));

    expect([first.item?.assigneeAgentId, second.item?.assigneeAgentId]).toEqual(["bot-lead", "bot-lead"]);
    expect(routed).toEqual([String(first.itemId), String(second.itemId)]);
  });

  it("in a project channel, an edit does not approve work that an attach cleared", async () => {
    const routed: string[] = [];
    const board = await openProjectBoard(routed);
    await turnOn(board);
    const { itemId } = await create(board, "Old task", bot("bot-lead"));
    db.prepare(
      "UPDATE slpc_work_items SET approved_at = '2026-12-23T12:00:00.000Z', approved_by = 'you' WHERE channel_id = ? AND id = ?",
    ).run(GROUP, itemId ?? 0);
    db.prepare("UPDATE slpc_work_items SET approved_at = NULL, approved_by = NULL WHERE channel_id = ?").run(GROUP);

    await Effect.runPromise(board.apply({ kind: "update", itemId: itemId ?? 0, title: "Old task, edited" }, "you"));

    expect((await itemOf(board, itemId ?? 0)).approvedAt).toBeNull();
    expect(routed).toEqual([]);
  });

  it("in a project channel, a planned task is not approved while the switch is off", async () => {
    const routed: string[] = [];
    const board = await openProjectBoard(routed);
    const { itemId } = await create(board, "Planned task", bot("bot-lead"));

    await Effect.runPromise(board.acceptCreated([itemId ?? 0]));

    expect((await itemOf(board, itemId ?? 0)).approvedAt).toBeNull();
    expect(routed).toEqual([]);
  });

  it("waits for a person while it is off, and starts the waiting work when it is turned on", async () => {
    const board = await openBoard();
    await withRoles(board);
    const { itemId } = await create(board, "Write the page", bot("bot-lead"));
    expect((await itemOf(board, itemId ?? 0)).approvedAt).toBeNull();

    await turnOn(board);

    const item = await itemOf(board, itemId ?? 0);
    expect(item).toMatchObject({ state: "Active", approvedBy: "BrewBot", assigneeAgentId: "bot-peer" });
    expect(groups.tasksFor("bot-peer")).toHaveLength(1);
  });

  it("starts the split of a goal only when the task of the Lead has ended", async () => {
    const board = await openBoard();
    await withRoles(board);
    await turnOn(board);
    const goal = await Effect.runPromise(board.newGoal({ channelId: GROUP, title: "Demo goal" }, "you"));
    const child = await create(board, "Child", bot("bot-lead"), goal.itemId ?? 0);
    await Effect.runPromise(board.reconcile(GROUP));
    expect((await itemOf(board, child.itemId ?? 0)).approvedAt).toBeNull();

    groups.finish(goal.item?.rootTaskId ?? "", "completed", "Split done");
    await Effect.runPromise(board.reconcile(GROUP));

    expect((await itemOf(board, child.itemId ?? 0)).state).toBe("Active");
    expect(groups.tasksFor("bot-peer")).toHaveLength(1);
  });

  it("starts a request of a person at once, and leaves other channels waiting", async () => {
    const board = await openBoard();
    await withRoles(board);
    await turnOn(board);
    const request = (channelId: string) =>
      Effect.runPromise(
        board.apply(
          { kind: "intake", workType: "Task", summary: "Do it", lane: "normal", createItem: true, channelId },
          "you",
        ),
      );
    addChannel("other", ["bot-peer"]);
    groups.groups.set("other", group("other", null, ["bot-peer"]));

    const here = await request(GROUP);
    const there = await request("other");

    expect((await itemOf(board, here.itemId ?? 0)).state).toBe("Active");
    expect((await itemOf(board, there.itemId ?? 0)).approvedAt).toBeNull();
  });

  it("does not restart blocked work, and notes once why an item cannot start", async () => {
    const board = await openBoard();
    await withRoles(board);
    const blocked = task("Task", "Blocked one");
    for (const state of ["Active", "Blocked"] as const) store().transition(blocked.id, state, "you");
    await setRole(board, "bot-peer", null);
    const lonely = task("Task", "No peer");
    await turnOn(board);
    await Effect.runPromise(board.reconcile(GROUP));

    expect((await itemOf(board, blocked.id)).approvedAt).toBeNull();
    expect((await itemOf(board, lonely.id)).approvedAt).toBeNull();
    const notes = (await activityOf(board, lonely.id)).filter((detail) => detail.startsWith("auto accept stopped: "));
    expect(notes).toHaveLength(1);
  });
});

describe("the channel tells who acts next", () => {
  const notes = () => [...groups.notes.values()];
  const children = async (board: SlpcBoardHandle, id: number) =>
    (await Effect.runPromise(board.item(id)))?.children ?? [];

  it("a failed QC check records a Bug for the peer and tags the peer from the QC bot", async () => {
    const { board, item } = await resolvedItem();
    await verdict(board, item.id, "fail", "The save button is empty\nR-DONE-01 broke");
    const [bug] = await children(board, item.id);
    const detail = await itemOf(board, bug?.id ?? 0);

    expect(detail).toMatchObject({
      type: "Bug",
      title: `QC of #${item.id}: The save button is empty`,
      assigneeAgentId: "bot-peer",
      state: "Active",
      parentId: item.id,
    });
    expect(notes()).toContainEqual({
      fromAgentId: "bot-qc",
      text: `@bot-peer Bug #${bug?.id} in #${item.id} Item Task: The save button is empty R-DONE-01 broke`,
    });
    expect(groups.tasksFor("bot-peer")).toHaveLength(2);
  });

  it("the Bug title is a whole sentence or summary, never cut mid-word or mid-sentence", async () => {
    const { board, item } = await resolvedItem();
    const longEvidence = `${"A recurring failure with many details. ".repeat(10)}The save button is empty.`;
    await verdict(board, item.id, "fail", `${longEvidence}\nR-DONE-01 broke`);
    const [bug] = await children(board, item.id);
    const detail = await itemOf(board, bug?.id ?? 0);
    expect(detail?.title.startsWith(`QC of #${item.id}: `)).toBe(true);
    expect(detail?.title.endsWith("…")).toBe(true);
    const body = detail?.title.slice(`QC of #${item.id}: `.length, -1) ?? "";
    expect(body.length).toBeLessThanOrEqual(180);
    expect(body.split("\n")).toHaveLength(1);
    expect(/[.!?…]$/u.test(body)).toBe(true);
    expect(detail?.description.startsWith(longEvidence)).toBe(true);
  });

  it("R-DEF-02 one reconcile retitles every QC defect from its stored description, closed ones included, and keeps evidence, state and approval", async () => {
    const { board, item } = await resolvedItem();
    const cut = `Old bug. ${"More failing detail here. ".repeat(30)}Second line\nR-DEF-01 FAIL: button dead`;
    await verdict(board, item.id, "fail", cut);
    const [bug] = await children(board, item.id);
    const bugId = bug?.id ?? 0;
    const before = await itemOf(board, bugId);
    expect(before?.title.startsWith(`QC of #${item.id}: `)).toBe(true);
    await Effect.runPromise(board.setSettings({ enabled: true, autoAcceptChannels: [GROUP] }));
    await Effect.runPromise(board.reconcile(GROUP));

    const after = await itemOf(board, bugId);
    expect(after?.title).toBe(`QC of #${item.id}: button dead`);
    expect(after?.description.startsWith("Old bug.")).toBe(true);
    expect(after?.state).toBe(before?.state);
    expect(after?.approvedAt).toBe(before?.approvedAt);
    expect(after?.approvedBy).toBe(before?.approvedBy);

    await Effect.runPromise(board.apply({ kind: "transition", itemId: item.id, state: "Active" }, "you"));
    await finishRoot(board, item.id, "fixed now");
    await Effect.runPromise(
      board.applyAsAgent({ kind: "verdict", itemId: item.id, result: "pass", evidence: "fixed" }, bot("bot-qc")),
    );
    await Effect.runPromise(board.reconcile(GROUP));
    const closed = await itemOf(board, bugId);
    expect(closed?.state).toBe("Closed");
    expect(closed?.title).toBe(`QC of #${item.id}: button dead`);
  });

  it("R-DEF-02 a hand-edited title keeps its text, with or without the QC prefix, across two reconciles", async () => {
    const { board, item } = await resolvedItem();
    const cut = `Old bug. ${"More failing detail here. ".repeat(30)}Second line\nR-DEF-01 FAIL: button dead`;
    await verdict(board, item.id, "fail", cut);
    const [bug] = await children(board, item.id);
    const bugId = bug?.id ?? 0;
    await Effect.runPromise(board.setSettings({ enabled: true, autoAcceptChannels: [GROUP] }));
    await Effect.runPromise(board.reconcile(GROUP));
    expect((await itemOf(board, bugId)).title).toBe(`QC of #${item.id}: button dead`);

    await Effect.runPromise(
      board.apply(
        { kind: "update", itemId: bugId, title: `QC of #${item.id}: Save button does nothing on iPhone` },
        "you",
      ),
    );
    await Effect.runPromise(board.reconcile(GROUP));
    await Effect.runPromise(board.reconcile(GROUP));
    expect((await itemOf(board, bugId)).title).toBe(`QC of #${item.id}: Save button does nothing on iPhone`);

    await Effect.runPromise(board.apply({ kind: "update", itemId: bugId, title: "Nút Lưu hỏng trên iPhone" }, "you"));
    await Effect.runPromise(board.reconcile(GROUP));
    await Effect.runPromise(board.reconcile(GROUP));
    expect((await itemOf(board, bugId)).title).toBe("Nút Lưu hỏng trên iPhone");
  });

  it("R-DEF-01 the title names the failing criterion line, without machine paths, and '...' is not a sentence end", async () => {
    const { board, item } = await resolvedItem();
    const evidence = [
      "Tự chạy lại trên worktree /Users/bao312/Desktop/plugin/worktrees/some-tree, mọi lệnh trong turn này.",
      "",
      "- R-PIPETOGGLE-04: FAIL (chạy thật, 3 ca): 04a inactive bị chặn... bấm không đổi trạng thái",
      "R-DONE-01 broke",
    ].join("\n");
    await verdict(board, item.id, "fail", evidence);
    const [bug] = await children(board, item.id);
    const detail = await itemOf(board, bug?.id ?? 0);
    expect(detail?.title).toBe(
      `QC of #${item.id}: (chạy thật, 3 ca): 04a inactive bị chặn... bấm không đổi trạng thái`,
    );
    expect(detail?.title).not.toContain("/Users/");
    expect(detail?.description.startsWith("Tự chạy lại")).toBe(true);
  });

  it("R-DEF-01 a bold criterion line with FAIL is chosen over a leading narrating line", async () => {
    const { board, item } = await resolvedItem();
    const evidence = "Kết quả: Độ khớp khớp 100%.\n**R-FIX-01: FAIL** — không có sửa code, chỉ phân tích";
    await verdict(board, item.id, "fail", evidence);
    const [bug] = await children(board, item.id);
    expect((await itemOf(board, bug?.id ?? 0))?.title).toBe(`QC of #${item.id}: không có sửa code, chỉ phân tích`);
  });

  it("R-DEF-01 a PASS line that merely contains the word fail is never chosen as the title", async () => {
    const { board, item } = await resolvedItem();
    const evidence = [
      "- R-A-01: PASS — một lần reconcile, không cần QC fail thêm",
      "- R-A-02: FAIL — nút Lưu không phản hồi",
    ].join("\n");
    await verdict(board, item.id, "fail", evidence);
    const [bug] = await children(board, item.id);
    expect((await itemOf(board, bug?.id ?? 0))?.title).toBe(`QC of #${item.id}: nút Lưu không phản hồi`);
  });

  it("R-DEF-01 a long line without a full sentence cuts at the nearest clause boundary", async () => {
    const { board, item } = await resolvedItem();
    const long =
      "- R-RBK-01: FAIL Bảng nút bật tắt không đổi trạng thái khi bấm, trạng thái chỉ đổi sau khi tải lại trang, " +
      "kết quả chạy thật vượt quá giới hạn cho phép VƯỢT ở bước xác minh thứ hai, cần kiểm lại toàn bộ luồng";
    await verdict(board, item.id, "fail", long);
    const [bug] = await children(board, item.id);
    const title = (await itemOf(board, bug?.id ?? 0)).title ?? "";
    const body = title.slice(`QC of #${item.id}: `.length);
    expect(body.endsWith("…")).toBe(true);
    expect(Array.from(body.slice(0, -1)).length).toBeLessThanOrEqual(180);
    expect(body.startsWith("Bảng nút bật tắt không đổi trạng thái khi bấm,")).toBe(true);
    expect(body).not.toContain("VƯỢT");
  });

  it("R-DEF-01 the summary drops a leading dash so the title does not start with a stray bullet", async () => {
    const { board, item } = await resolvedItem();
    await verdict(board, item.id, "fail", `**R-WIDE-01: FAIL** — ${"dài lắm ".repeat(60)}`);
    const [bug] = await children(board, item.id);
    const title = (await itemOf(board, bug?.id ?? 0)).title ?? "";
    expect(title.startsWith(`QC of #${item.id}: dài lắm`)).toBe(true);
    expect(title).not.toContain("—");
  });

  it("retitleDefect refuses an item that is not a QC defect", async () => {
    const board = await openBoard();
    await withRoles(board);
    const plain = task("Task", "Plain item");
    expect(() => store().retitleDefect(plain.id, "New name", "you")).toThrow();
    expect((await itemOf(board, plain.id)).title).toBe("Plain item");
  });

  it("the Bug starts no work of its own, keeps one record for each item, and closes when QC passes", async () => {
    const { board, item } = await resolvedItem();
    await verdict(board, item.id, "fail", "round 1 broke");
    await finishRoot(board, item.id, "done 2");
    await verdict(board, item.id, "fail", "round 2 broke");
    const bugs = await children(board, item.id);
    const bugId = bugs[0]?.id ?? 0;

    expect(bugs).toHaveLength(1);
    expect(await codeOf(verdictEffect(board, bugId))).toBe("error.slpc.invalid");

    await finishRoot(board, item.id, "done 3");
    expect((await itemOf(board, item.id)).state).toBe("Resolved");
    await verdict(board, item.id, "pass", "all good");
    expect((await itemOf(board, bugId)).state).toBe("Closed");
    expect(groups.tasksFor("bot-peer")).toHaveLength(3);
    expect(groups.tasksFor("bot-qc")).toHaveLength(3);
    expect(groups.tasksFor("bot-lead")).toHaveLength(1);
  });

  it("each finished step tags the next member, and a closed item tags the person once", async () => {
    const { board, item } = await resolvedItem();
    await verdict(board, item.id, "pass", "all good");
    await Effect.runPromise(
      board.applyAsAgent({ kind: "transition", itemId: item.id, state: "Closed" }, bot("bot-lead")),
    );
    await Effect.runPromise(board.reconcile(GROUP));

    expect(notes().map((note) => note.text)).toEqual([
      `@bot-qc #${item.id} Item Task is ready for QC.`,
      `@bot-lead #${item.id} Item Task passed QC. Check it and close it.`,
      `@you #${item.id} Item Task is done.`,
    ]);
  });

  it("a blocked item asks the person, and an item that the person closes does not", async () => {
    const { board, item } = await resolvedItem();
    for (const round of [1, 2, 3]) {
      await verdict(board, item.id, "fail", `round ${round} broke`);
      if (round < 3) await finishRoot(board, item.id, "again");
    }
    const [bug] = await children(board, item.id);
    expect(notes().at(-1)?.text).toContain(`@you #${item.id} Item Task is blocked and needs you.`);
    expect((await itemOf(board, bug?.id ?? 0)).state).toBe("Blocked");

    const other = make("Task", "By hand");
    await approveOne(board, other.id);
    await finishRoot(board, other.id, "done");
    const before = notes().filter((note) => note.text.startsWith("@you")).length;
    await Effect.runPromise(board.apply({ kind: "transition", itemId: other.id, state: "Closed" }, "you"));
    expect(notes().filter((note) => note.text.startsWith("@you"))).toHaveLength(before);
  });

  it("a bot that needs a person blocks its item, asks once, and loses no round", async () => {
    const board = await openBoard();
    await withRoles(board);
    const item = make("Task", "Menu", null, "R-MENU-01 three dishes");
    await approveOne(board, item.id);
    const peer = bot("bot-peer");
    await Effect.runPromise(
      board.applyAsAgent(
        {
          kind: "intervention",
          itemId: item.id,
          type: "escalation",
          source: "agent",
          description: "Which three dishes, and what do they cost?",
        },
        peer,
      ),
    );
    await finishRoot(board, item.id, "I wait for the dishes.");

    expect((await itemOf(board, item.id)).state).toBe("Blocked");
    expect(groups.tasksFor("bot-peer")).toHaveLength(1);
    expect(notes().map((note) => note.text)).toEqual([
      `@you #${item.id} Menu is blocked and needs you. Which three dishes, and what do they cost? Answer in this chat, and the work goes on.`,
    ]);

    await Effect.runPromise(board.apply({ kind: "transition", itemId: item.id, state: "Active" }, "you"));
    expect(groups.tasksFor("bot-peer")).toHaveLength(2);
    await finishRoot(board, item.id, "R-MENU-01 done");
    expect((await itemOf(board, item.id)).state).toBe("Resolved");
  });

  it("a QC bot that escalates and fails the work stops the item in the first round", async () => {
    const { board, item } = await resolvedItem();
    await Effect.runPromise(
      board.applyAsAgent(
        { kind: "intervention", itemId: item.id, type: "escalation", source: "reviewer", description: "Which number?" },
        bot("bot-qc"),
      ),
    );
    await verdict(board, item.id, "fail", "The number is missing");

    expect((await itemOf(board, item.id)).state).toBe("Blocked");
    expect(groups.tasksFor("bot-peer")).toHaveLength(1);
    expect(notes().at(-1)?.text).toBe(
      `@you #${item.id} Item Task is blocked and needs you. Which number? Answer in this chat, and the work goes on.`,
    );
  });

  it("work that a bot finishes after a person answered in the chat goes to QC", async () => {
    const board = await openBoard();
    await withRoles(board);
    const item = make("Task", "Menu", null, "R-MENU-01 three dishes");
    await approveOne(board, item.id);
    await Effect.runPromise(
      board.applyAsAgent(
        { kind: "intervention", itemId: item.id, type: "escalation", source: "agent", description: "Which dishes?" },
        bot("bot-peer"),
      ),
    );
    await finishRoot(board, item.id, "I wait.");
    for (const text of [`#${item.id} still waits`, `#${item.id}1 R-MENU-01 done`]) {
      groups.answered = { taskId: "chat-1", text };
      await Effect.runPromise(board.reconcile(GROUP));
      expect((await itemOf(board, item.id)).state).toBe("Blocked");
    }

    groups.answered = { taskId: "chat-1", text: `#${item.id} R-MENU-01 done` };
    await Effect.runPromise(board.reconcile(GROUP));
    await Effect.runPromise(board.reconcile(GROUP));

    expect((await itemOf(board, item.id)).state).toBe("Resolved");
    expect(groups.tasksFor("bot-peer")).toHaveLength(1);
    expect(groups.tasksFor("bot-qc")).toHaveLength(1);
    await verdict(board, item.id, "pass", "R-MENU-01 PASS");
    expect(groups.tasksFor("bot-lead")).toHaveLength(1);
  });

  it("the work of a bot names the team with the roles and the IDs to ask", async () => {
    const { board } = await resolvedItem();
    await Effect.runPromise(board.reconcile(GROUP));
    expect(groups.tasksFor("bot-peer")[0]?.instruction).toContain("name-bot-qc (qc, bot-qc)");
    expect(groups.tasksFor("bot-qc")[0]?.instruction).toContain("name-bot-peer (peer, bot-peer)");
  });
});

describe("an edit after the work has moved on", () => {
  it("opens a new task when an item is edited in a rework round and approved again", async () => {
    const { board, item } = await resolvedItem();
    await verdict(board, item.id, "fail", "R-DONE-01 broke");
    const old = rootOf(item.id);
    await Effect.runPromise(board.apply({ kind: "update", itemId: item.id, title: "New text" }, "you"));
    await approveOne(board, item.id);

    const now = groups.tasksFor("bot-peer").at(-1);
    expect(groups.cancelled).toContain(old);
    expect(rootOf(item.id)).not.toBe(old);
    expect(now?.state).toBe("queued");
    expect(now?.instruction).toContain("New text");
    await Effect.runPromise(board.reconcile(GROUP));
    expect((await itemOf(board, item.id)).state).toBe("Active");
  });

  it("a Resolved item that is edited waits for approval again, and its QC task is cancelled", async () => {
    for (const type of ["Task", "Bug", "User Story"] as const) {
      const { board, item } = await resolvedItem(type, "bot-peer");
      const qc = (await itemOf(board, item.id)).qcTaskId;
      await Effect.runPromise(board.apply({ kind: "update", itemId: item.id, title: "New text" }, "you"));

      expect(await itemOf(board, item.id)).toMatchObject({ state: "Active", approvedAt: null, qcTaskId: null });
      expect(groups.cancelled).toContain(qc);
      expect((await approveOne(board, item.id)).items[0]).toMatchObject({ approved: true });
      await finishRoot(board, item.id, "done again");
      expect((await itemOf(board, item.id)).state).toBe("Resolved");
    }
  });
});

describe("a person hears about work that no bot continues", () => {
  const toPerson = () => [...groups.notes.values()].map((note) => note.text).filter((text) => text.startsWith("@you"));

  it("gives the reason of this stop, not of an earlier one", async () => {
    const { board, item } = await resolvedItem();
    for (const round of [1, 2, 3]) {
      await verdict(board, item.id, "fail", `round ${round} broke`);
      if (round < 3) await finishRoot(board, item.id, "again");
    }
    await Effect.runPromise(board.apply({ kind: "transition", itemId: item.id, state: "Active" }, "you"));
    groups.finish(rootOf(item.id) ?? "", "failed", "The model is signed out.");
    await Effect.runPromise(board.reconcile(GROUP));

    expect(toPerson().at(-1)).toContain("The model is signed out.");
    expect(toPerson().at(-1)).not.toContain("round 3 broke");
  });

  it("when the QC task ends without a verdict", async () => {
    const { board, item } = await resolvedItem();
    groups.finish(groups.tasksFor("bot-qc")[0]?.id ?? "", "completed", "looks fine");
    await Effect.runPromise(board.reconcile(GROUP));
    await Effect.runPromise(board.reconcile(GROUP));

    expect(toPerson()).toEqual([
      `@you #${item.id} Item Task waits for you. The QC task ended without a verdict. Give the verdict in Harness.`,
    ]);
  });

  it("when the QC bot asks a question and gives no verdict", async () => {
    const { board, item } = await resolvedItem();
    await Effect.runPromise(
      board.applyAsAgent(
        { kind: "intervention", itemId: item.id, type: "escalation", source: "reviewer", description: "Which number?" },
        bot("bot-qc"),
      ),
    );
    groups.finish(groups.tasksFor("bot-qc")[0]?.id ?? "", "completed", "I wait");
    await Effect.runPromise(board.reconcile(GROUP));

    expect(toPerson()[0]).toContain("waits for you. Which number? The QC task ended without a verdict.");
  });

  it("when the channel has no QC that can check the work", async () => {
    const board = await openBoard();
    await withRoles(board);
    await setRole(board, "bot-qc", null);
    const item = make("Task", "No QC");
    await approveOne(board, item.id);
    await finishRoot(board, item.id, "done");
    await Effect.runPromise(board.reconcile(GROUP));

    expect(toPerson()).toEqual([
      `@you #${item.id} No QC waits for you. This channel has no other QC to check it. Check it and close it in Harness.`,
    ]);
  });

  it("when the task of the Lead ends and the item is still open, or there is no Lead", async () => {
    const { board, item } = await resolvedItem();
    await verdict(board, item.id, "pass", "all good");
    await Effect.runPromise(board.reconcile(GROUP));
    expect(toPerson()).toEqual([]);
    groups.finish(groups.tasksFor("bot-lead")[0]?.id ?? "", "failed", "stopped");
    await Effect.runPromise(board.reconcile(GROUP));

    const other = make("Task", "No lead");
    await approveOne(board, other.id);
    await finishRoot(board, other.id, "done");
    await setRole(board, "bot-lead", null);
    await verdict(board, other.id, "pass", "all good");
    await Effect.runPromise(board.reconcile(GROUP));

    expect(toPerson()).toEqual([
      `@you #${item.id} Item Task waits for you. It passed QC, and no Lead closed it. Close it in Harness.`,
      `@you #${other.id} No lead waits for you. It passed QC, and no Lead closed it. Close it in Harness.`,
    ]);
  });

  it("does not tag the person who resolved the item by hand", async () => {
    const board = await openBoard();
    await withRoles(board);
    await setRole(board, "bot-qc", null);
    const item = make("Task", "By hand");
    await approveOne(board, item.id);
    await Effect.runPromise(board.apply({ kind: "transition", itemId: item.id, state: "Resolved" }, "you"));
    await Effect.runPromise(board.reconcile(GROUP));

    expect(toPerson()).toEqual([]);
  });

  it("when the split of a goal fails, ends with no items, or is ready to approve", async () => {
    const board = await openBoard();
    await withRoles(board);
    const goal = async (title: string) =>
      (await Effect.runPromise(board.newGoal({ channelId: GROUP, title }, "you"))).itemId ?? 0;
    const failed = await goal("Fails");
    groups.finish(rootOf(failed) ?? "", "failed", "Signed out.");
    await Effect.runPromise(board.reconcile(GROUP));
    const empty = await goal("Empty");
    await finishRoot(board, empty, "What is the budget?");
    const ready = await goal("Ready");
    const child = store().create({ type: "Task", title: "Child", channelId: GROUP, parentId: ready }, "you");
    await finishRoot(board, ready, "Split done");
    await Effect.runPromise(board.reconcile(GROUP));

    expect(toPerson()).toEqual([
      `@you Goal #${failed} Fails was not split into work items. Signed out.`,
      `@you Goal #${empty} Empty was not split into work items. What is the budget?`,
      `@you Goal #${ready} Ready is split. Approve #${child.id} in Harness to start the work.`,
    ]);
  });
});

describe("a channel with more than one Peer and QC", () => {
  it("gives new work to the member with the least open work, and skips a member who left", async () => {
    const board = await openBoard();
    addChannel("wide", ["bot-lead", "peer-0", "peer-1", "peer-2", "qc-1", "qc-2"]);
    groups.groups.set("wide", group("wide", "bot-lead", ["bot-lead", "peer-1", "peer-2", "qc-1", "qc-2"]));
    for (const [agentId, role] of [
      ["bot-lead", "lead"],
      ["peer-0", "peer"],
      ["peer-1", "peer"],
      ["peer-2", "peer"],
      ["qc-1", "qc"],
      ["qc-2", "qc"],
    ] as const)
      await Effect.runPromise(board.setRole({ channelId: "wide", agentId, role }));
    const items = [1, 2, 3, 4].map((n) => store().create({ type: "Task", title: `T${n}`, channelId: "wide" }, "you"));
    for (const item of items) await approveOne(board, item.id, "wide");

    expect(groups.tasksFor("peer-0")).toHaveLength(0);
    expect(groups.tasksFor("peer-1")).toHaveLength(2);
    expect(groups.tasksFor("peer-2")).toHaveLength(2);

    for (const item of items) groups.finish(rootOf(item.id) ?? "", "completed", "done");
    await Effect.runPromise(board.reconcile("wide"));
    expect(groups.tasksFor("qc-1")).toHaveLength(2);
    expect(groups.tasksFor("qc-2")).toHaveLength(2);
  });
});

describe("parents and long notes", () => {
  it("continues the old parent when its last open child moves to another parent", async () => {
    const board = await openBoard();
    await withRoles(board);
    const parent = make("Task", "Parent");
    const child = store().create({ type: "Task", title: "Child", channelId: GROUP, parentId: parent.id }, "you");
    await approveOne(board, parent.id);
    await finishRoot(board, parent.id, "waiting for the child");
    await Effect.runPromise(board.apply({ kind: "update", itemId: child.id, parentId: null }, "you"));

    expect(groups.tasksFor("bot-peer").at(-1)?.instruction).toContain("The child items are finished.");
  });

  it("keeps the requirement IDs of a long result with emoji", async () => {
    const { board, item } = await resolvedItem("Task", null, "R-DONE-01 works");
    await finishRoot(board, item.id, `${"😀".repeat(3000)} R-DONE-01`);
    const detail = await Effect.runPromise(board.item(item.id));

    expect(detail?.review?.requirements[0]?.covered).toBe(true);
  });

  it("takes the same long verdict with emoji twice without an error", async () => {
    const { board, item } = await resolvedItem();
    const evidence = `x${"😀".repeat(1500)}`;
    await verdict(board, item.id, "pass", evidence);

    expect((await verdict(board, item.id, "pass", evidence)).itemId).toBe(item.id);
  });
});

describe("a person answers in the thread of a blocked item", () => {
  it("the same task goes on, and its result goes to QC and does not ask the old question again", async () => {
    const board = await openBoard();
    await withRoles(board);
    const item = make("Task", "Menu");
    await approveOne(board, item.id);
    await Effect.runPromise(
      board.applyAsAgent(
        { kind: "intervention", itemId: item.id, type: "escalation", source: "agent", description: "Which dishes?" },
        bot("bot-peer"),
      ),
    );
    await finishRoot(board, item.id, "I wait.");
    const root = rootOf(item.id) ?? "";
    expect((await itemOf(board, item.id)).state).toBe("Blocked");

    groups.setState(root, "running");
    await Effect.runPromise(board.reconcile(GROUP));
    expect((await itemOf(board, item.id)).state).toBe("Active");
    await finishRoot(board, item.id, "done");

    expect((await itemOf(board, item.id)).state).toBe("Resolved");
    expect(groups.tasksFor("bot-qc")).toHaveLength(1);
  });
});

describe("R-RB-23 a paused channel task shows on its item", () => {
  it("R-RB-23 a paused task marks its Active item as interrupted in the detail and in the list", async () => {
    const board = await openBoard();
    await withRoles(board);
    const item = task("Task", "Paused by app exit");
    await approveOne(board, item.id);
    const [sent] = groups.tasksFor("bot-peer");
    groups.setState(sent?.id ?? "", "paused");
    await Effect.runPromise(board.reconcile(GROUP));
    const detail = await itemOf(board, item.id);
    const page = await Effect.runPromise(board.items({ filter: { channelId: GROUP }, page: 1 }));

    expect(detail.state).toBe("Active");
    expect(detail.taskOutcome).toBeNull();
    expect(detail.interruptedTaskId).toBe(sent?.id);
    expect(page.items.find((listed) => listed.id === item.id)?.interruptedTaskId).toBe(sent?.id);
  });

  it("R-RB-23 the flag clears when the task runs again", async () => {
    const board = await openBoard();
    await withRoles(board);
    const item = task("Task", "Resumed");
    await approveOne(board, item.id);
    const [sent] = groups.tasksFor("bot-peer");
    groups.setState(sent?.id ?? "", "paused");
    await Effect.runPromise(board.reconcile(GROUP));
    groups.setState(sent?.id ?? "", "running");

    expect((await itemOf(board, item.id)).interruptedTaskId).toBeUndefined();
  });

  it("R-RB-23 a Closed item is never marked interrupted", async () => {
    const board = await openBoard();
    await withRoles(board);
    const item = task("Task", "Closed item");
    await approveOne(board, item.id);
    const [sent] = groups.tasksFor("bot-peer");
    groups.setState(sent?.id ?? "", "paused");
    db.prepare("UPDATE slpc_work_items SET state = 'Closed' WHERE id = ?").run(item.id);

    expect((await itemOf(board, item.id)).interruptedTaskId).toBeUndefined();
  });
});

describe("R-RB-37 two bots work at once", () => {
  it("R-RB-37 two approved Tasks of two peers are both Active, and both bots run their task", async () => {
    const members = ["bot-lead", "bot-peer", "bot-peer2", "bot-qc", "bot-sup"];
    db.prepare("UPDATE projection_channels SET channel_json = ? WHERE channel_id = ?").run(
      JSON.stringify({ channelId: GROUP, members: members.map((agentId) => ({ agentId })) }),
      GROUP,
    );
    groups.groups.set(GROUP, group(GROUP, "bot-lead", members));
    const board = await openBoard();
    await withRoles(board);
    await setRole(board, "bot-peer2", "peer");
    const first = task("Task", "First job");
    const second = task("Task", "Second job");
    store().assign(first.id, { agentId: "bot-peer" }, "you");
    store().assign(second.id, { agentId: "bot-peer2" }, "you");

    await approveOne(board, first.id);
    await approveOne(board, second.id);
    const sentToFirst = groups.tasksFor("bot-peer");
    const sentToSecond = groups.tasksFor("bot-peer2");
    for (const sent of [...sentToFirst, ...sentToSecond]) groups.setState(sent.id, "running");

    expect((await itemOf(board, first.id)).state).toBe("Active");
    expect((await itemOf(board, second.id)).state).toBe("Active");
    expect(sentToFirst).toHaveLength(1);
    expect(sentToSecond).toHaveLength(1);
    expect(sentToFirst.map((sent) => sent.state)).toEqual(["running"]);
    expect(sentToSecond.map((sent) => sent.state)).toEqual(["running"]);
  });
});
