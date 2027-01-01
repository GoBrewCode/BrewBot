// @vitest-environment node
import { DatabaseSync } from "node:sqlite";
import { Effect } from "effect";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { migrateBrewBotDatabase } from "../brewbot-database-schema";
import { createSlpcBoard, type SlpcBoardHandle } from "./slpc-board";
import type { SlpcAgentCaller, SlpcBoardError } from "./slpc-board-handle";
import type { SlpcRole } from "./slpc-schema";
import { SlpcStore } from "./slpc-store";

const databases: DatabaseSync[] = [];
const boards: SlpcBoardHandle[] = [];
let db: DatabaseSync;
let tick: number;

beforeEach(() => {
  db = new DatabaseSync(":memory:");
  databases.push(db);
  db.exec("PRAGMA foreign_keys = ON");
  migrateBrewBotDatabase(db);
  tick = 0;
  addChannel("group-a", ["bot-lead", "bot-peer", "bot-qc"]);
  addChannel("group-b", ["bot-other"]);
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

async function openBoard(): Promise<SlpcBoardHandle> {
  const board = await Effect.runPromise(
    createSlpcBoard({
      database: { connection: db },
      changed: () => {},
      now: () => new Date(Date.UTC(2026, 11, 23, 10, 0, tick++)),
    }),
  );
  boards.push(board);
  await Effect.runPromise(board.setSettings({ enabled: true }));
  return board;
}

function bot(agentId: string, channelId: string | null = "group-a"): SlpcAgentCaller {
  return { agentId, name: `name-${agentId}`, channelId };
}

async function personCreates(type: "Task" | "Bug" | "Feature", title: string, channelId?: string) {
  const store = new SlpcStore(db, () => "2026-12-23T10:00:00.000Z");
  return store.create({ type, title, channelId: channelId ?? null }, "you");
}

async function setRole(board: SlpcBoardHandle, agentId: string, role: SlpcRole | null, channelId = "group-a") {
  return Effect.runPromise(board.setRole({ channelId, agentId, role }));
}

async function approve(board: SlpcBoardHandle, itemId: number) {
  return Effect.runPromise(
    board.apply({ kind: "intervention", itemId, type: "approval", source: "human", description: "Approved" }, "you"),
  );
}

async function refusedCode(effect: Effect.Effect<unknown, SlpcBoardError>): Promise<string | null> {
  return Effect.runPromise(
    effect.pipe(
      Effect.as(null),
      Effect.catch((error) => Effect.succeed(error.code)),
    ),
  );
}

describe("a request that a person files in a channel", () => {
  const request = { kind: "intake", workType: "Task", summary: "Demo", lane: "normal", createItem: true } as const;

  it("belongs to the channel, and its approval gives it to the bot with the role", async () => {
    const board = await openBoard();
    await setRole(board, "bot-peer", "peer");
    const { item } = await Effect.runPromise(board.apply({ ...request, channelId: "group-a" }, "you"));
    expect(item?.channelId).toBe("group-a");
    await approve(board, item?.id ?? 0);
    expect((await Effect.runPromise(board.item(item?.id ?? 0)))?.item.assigneeAgentId).toBe("bot-peer");
  });

  it("is refused when the channel does not exist", async () => {
    const board = await openBoard();
    expect(await refusedCode(board.apply({ ...request, channelId: "missing" }, "you"))).toBe("error.slpc.invalid");
  });

  it("stays in the caller's channel when a bot names another one", async () => {
    const board = await openBoard();
    const { item } = await Effect.runPromise(board.applyAsAgent({ ...request, channelId: "group-b" }, bot("bot-lead")));
    expect(item?.channelId).toBe("group-a");
  });
});

describe("R-SW-09 roles of a group", () => {
  it("R-SW-09 gives a member bot a role and lists it", async () => {
    const board = await openBoard();
    const roles = await setRole(board, "bot-peer", "peer");

    expect(roles).toEqual([{ agentId: "bot-peer", role: "peer" }]);
    expect(await Effect.runPromise(board.roles("group-a"))).toEqual([{ agentId: "bot-peer", role: "peer" }]);
  });

  it("R-SW-09 refuses a role for a bot that is not a member of the group", async () => {
    const board = await openBoard();

    expect(await refusedCode(board.setRole({ channelId: "group-a", agentId: "bot-stranger", role: "peer" }))).toBe(
      "error.slpc.invalid",
    );
    expect(await Effect.runPromise(board.roles("group-a"))).toEqual([]);
  });

  it("R-SW-09 gives the lead role to one bot at a time, and the old lead becomes a peer", async () => {
    const board = await openBoard();
    await setRole(board, "bot-lead", "lead");
    const roles = await setRole(board, "bot-qc", "lead");

    expect(roles).toEqual([
      { agentId: "bot-lead", role: "peer" },
      { agentId: "bot-qc", role: "lead" },
    ]);
  });

  it("keeps one supervisor in a group and lets that bot supervise another group", async () => {
    addChannel("group-c", ["bot-peer", "bot-other"]);
    const board = await openBoard();
    await setRole(board, "bot-lead", "supervisor");
    expect(await setRole(board, "bot-peer", "supervisor")).toEqual([
      { agentId: "bot-lead", role: "peer" },
      { agentId: "bot-peer", role: "supervisor" },
    ]);

    const roles = board.setRole({ channelId: "group-c", agentId: "bot-peer", role: "supervisor" });
    expect(await Effect.runPromise(roles)).toEqual([{ agentId: "bot-peer", role: "supervisor" }]);
    expect((await Effect.runPromise(board.overview())).supervisorAgentId).toBe("bot-peer");
  });

  it("R-SW-09 replaces the supervisor of every other group whose members include the new bot", async () => {
    addChannel("group-c", ["bot-lead", "bot-peer"]);
    const board = await openBoard();
    await setRole(board, "bot-lead", "supervisor");
    await setRole(board, "bot-lead", "supervisor", "group-c");

    await setRole(board, "bot-peer", "supervisor");

    const replaced = [
      { agentId: "bot-lead", role: "peer" },
      { agentId: "bot-peer", role: "supervisor" },
    ];
    expect(await Effect.runPromise(board.roles("group-a"))).toEqual(replaced);
    expect(await Effect.runPromise(board.roles("group-c"))).toEqual(replaced);
    expect((await Effect.runPromise(board.overview())).supervisorAgentId).toBe("bot-peer");
  });

  it("R-SW-09 refuses a new supervisor that is not a member of every group with a supervisor, and changes nothing", async () => {
    addChannel("group-c", ["bot-lead"]);
    const board = await openBoard();
    await setRole(board, "bot-lead", "supervisor");
    await setRole(board, "bot-lead", "supervisor", "group-c");

    expect(await refusedCode(board.setRole({ channelId: "group-a", agentId: "bot-peer", role: "supervisor" }))).toBe(
      "error.slpc.supervisor",
    );
    expect(await Effect.runPromise(board.roles("group-a"))).toEqual([{ agentId: "bot-lead", role: "supervisor" }]);
    expect(await Effect.runPromise(board.roles("group-c"))).toEqual([{ agentId: "bot-lead", role: "supervisor" }]);
  });

  it("refuses a second supervisor in another group until the first role is cleared", async () => {
    const board = await openBoard();
    await setRole(board, "bot-lead", "supervisor");
    const second = { channelId: "group-b", agentId: "bot-other", role: "supervisor" } as const;

    expect(await refusedCode(board.setRole(second))).toBe("error.slpc.supervisor");
    await setRole(board, "bot-lead", null);
    expect(await Effect.runPromise(board.setRole(second))).toEqual([{ agentId: "bot-other", role: "supervisor" }]);
  });

  it("R-ORG-02 keeps one chief of staff for all departments, next to the supervisor", async () => {
    addChannel("group-c", ["bot-lead", "bot-peer"]);
    const board = await openBoard();
    await setRole(board, "bot-qc", "supervisor");
    await setRole(board, "bot-lead", "chief");
    await setRole(board, "bot-lead", "chief", "group-c");
    await setRole(board, "bot-peer", "chief");

    expect(await Effect.runPromise(board.roles("group-c"))).toEqual([
      { agentId: "bot-lead", role: "peer" },
      { agentId: "bot-peer", role: "chief" },
    ]);
    const overview = await Effect.runPromise(board.overview());
    expect(overview.chiefAgentId).toBe("bot-peer");
    expect(overview.supervisorAgentId).toBe("bot-qc");
  });

  it("R-ORG-07 counts the work of each department apart, without removed items", async () => {
    const board = await openBoard();
    const waiting = await personCreates("Task", "Waiting", "group-a");
    const blocked = await personCreates("Task", "Blocked", "group-a");
    const done = await personCreates("Task", "Done", "group-a");
    const removed = await personCreates("Task", "Removed", "group-a");
    await personCreates("Task", "Other", "group-b");
    await personCreates("Task", "No department");
    const setState = db.prepare("UPDATE slpc_work_items SET state = ?, approved_at = ? WHERE id = ?");
    setState.run("Blocked", "2026-12-23T10:00:00.000Z", blocked.id);
    setState.run("Closed", "2026-12-23T10:00:00.000Z", done.id);
    setState.run("Removed", null, removed.id);

    expect(waiting.state).toBe("New");
    expect((await Effect.runPromise(board.overview())).departments).toEqual([
      {
        channelId: "group-a",
        total: 3,
        done: 1,
        blocked: 1,
        pendingApproval: 1,
        active: 0,
        needsYou: 2,
        doneToday: 0,
        busyBots: 0,
        working: [],
      },
      {
        channelId: "group-b",
        total: 1,
        done: 0,
        blocked: 0,
        pendingApproval: 1,
        active: 0,
        needsYou: 1,
        doneToday: 0,
        busyBots: 0,
        working: [],
      },
    ]);
  });

  it("R-ORG-01 counts active items, busy bots, needs-you and done-today exactly", async () => {
    const board = await openBoard();
    const approvedAt = "2026-12-23T09:00:00.000Z";
    const fresh = await personCreates("Task", "Waiting for approval", "group-a");
    const blocked = await personCreates("Task", "Blocked", "group-a");
    const closedToday = await personCreates("Task", "Closed today", "group-a");
    const closedYesterday = await personCreates("Task", "Closed yesterday", "group-a");
    const working = [
      await personCreates("Task", "Working 1", "group-a"),
      await personCreates("Task", "Working 2", "group-a"),
      await personCreates("Task", "Working 3", "group-a"),
    ];
    const setItem = db.prepare(
      "UPDATE slpc_work_items SET state = ?, approved_at = ?, assignee_agent_id = ? WHERE id = ?",
    );
    setItem.run("New", null, null, fresh.id);
    setItem.run("Blocked", approvedAt, "bot-qc", blocked.id);
    setItem.run("Closed", approvedAt, "bot-qc", closedToday.id);
    setItem.run("Closed", approvedAt, "bot-qc", closedYesterday.id);
    for (const item of working) setItem.run("Active", approvedAt, "bot-peer", item.id);
    const log = db.prepare(
      "INSERT INTO slpc_work_item_activity (work_item_id, actor, event, new_state, created_at) VALUES (?, 'you', 'state_changed', 'Closed', ?)",
    );
    log.run(closedToday.id, "2026-12-23T10:00:00.000Z");
    log.run(closedYesterday.id, "2026-12-21T10:00:00.000Z");

    const [groupA] = (await Effect.runPromise(board.overview())).departments;
    expect(groupA).toMatchObject({
      channelId: "group-a",
      total: 7,
      done: 2,
      blocked: 1,
      pendingApproval: 1,
      active: 3,
      needsYou: 2,
      doneToday: 1,
      busyBots: 1,
    });
  });

  it("R-ORG-09 ranks the bots by the work they closed in the last 7 days", async () => {
    const board = await openBoard();
    const close = db.prepare("UPDATE slpc_work_items SET state = 'Closed', assignee_agent_id = ? WHERE id = ?");
    const log = db.prepare(
      "INSERT INTO slpc_work_item_activity (work_item_id, actor, event, new_state, created_at) VALUES (?, 'you', 'state_changed', 'Closed', ?)",
    );
    for (const [agentId, at] of [
      ["bot-peer", "2026-12-22T10:00:00.000Z"],
      ["bot-lead", "2026-12-21T10:00:00.000Z"],
      ["bot-lead", "2026-12-20T10:00:00.000Z"],
      ["bot-qc", "2026-12-01T10:00:00.000Z"],
    ] as const) {
      const { id } = await personCreates("Task", "Work", "group-a");
      close.run(agentId, id);
      log.run(id, at);
    }

    expect((await Effect.runPromise(board.overview())).leaders).toEqual([
      { agentId: "bot-lead", done: 2 },
      { agentId: "bot-peer", done: 1 },
    ]);
  });

  it("does not count the supervisor of an archived group", async () => {
    const board = await openBoard();
    await setRole(board, "bot-lead", "supervisor");
    db.exec(
      "UPDATE projection_channels SET channel_json = json_set(channel_json, '$.archived', json('true')) WHERE channel_id = 'group-a'",
    );
    expect((await Effect.runPromise(board.overview())).supervisorAgentId).toBeNull();
  });

  it("R-SW-09 clears a role with null and keeps the other roles of the group", async () => {
    const board = await openBoard();
    await setRole(board, "bot-lead", "lead");
    await setRole(board, "bot-peer", "peer");
    const roles = await setRole(board, "bot-peer", null);

    expect(roles).toEqual([{ agentId: "bot-lead", role: "lead" }]);
  });

  it("R-SW-09 hides the role of a bot that has left the group", async () => {
    const board = await openBoard();
    await setRole(board, "bot-peer", "peer");
    db.prepare("UPDATE projection_channels SET channel_json = ? WHERE channel_id = 'group-a'").run(
      JSON.stringify({ channelId: "group-a", members: [{ agentId: "bot-lead" }] }),
    );

    expect(await Effect.runPromise(board.roles("group-a"))).toEqual([]);
  });

  it("R-SW-09 refuses a role change for a group that does not exist", async () => {
    const board = await openBoard();

    expect(await refusedCode(board.setRole({ channelId: "no-such-group", agentId: "bot-peer", role: "peer" }))).toBe(
      "error.slpc.invalid",
    );
  });
});

describe("R-SW-09 a bot's change in a group is refused by its role", () => {
  it("R-SW-09 a peer that tries to close its own Task is refused and nothing is written", async () => {
    const board = await openBoard();
    await setRole(board, "bot-peer", "peer");
    await setRole(board, "bot-lead", "lead");
    const task = await personCreates("Task", "Peer task", "group-a");
    await Effect.runPromise(
      board.applyAsAgent({ kind: "assign", itemId: task.id, assignee: { agentId: "bot-peer" } }, bot("bot-lead")),
    );
    await approve(board, task.id);
    await Effect.runPromise(
      board.applyAsAgent({ kind: "transition", itemId: task.id, state: "Active" }, bot("bot-peer")),
    );
    await Effect.runPromise(
      board.applyAsAgent({ kind: "transition", itemId: task.id, state: "Resolved" }, bot("bot-peer")),
    );
    const before = await Effect.runPromise(board.item(task.id));
    const code = await refusedCode(
      board.applyAsAgent({ kind: "transition", itemId: task.id, state: "Closed" }, bot("bot-peer")),
    );
    const after = await Effect.runPromise(board.item(task.id));

    expect(code).toBe("error.slpc.role");
    expect(after?.item.state).toBe("Resolved");
    expect(after?.activity.length).toBe(before?.activity.length);
  });

  it("R-SW-09 a bot with no role in a group with roles writes nothing", async () => {
    const board = await openBoard();
    await setRole(board, "bot-lead", "lead");
    const code = await refusedCode(
      board.applyAsAgent({ kind: "create", type: "Bug", title: "Stranger bug" }, bot("bot-stranger")),
    );

    expect(code).toBe("error.slpc.role");
    expect(await Effect.runPromise(board.items({ filter: {} }))).toMatchObject({ total: 0 });
  });

  it("R-SW-09 a bot that records an approval is refused by the service and nothing is approved", async () => {
    const board = await openBoard();
    await setRole(board, "bot-lead", "lead");
    const task = await personCreates("Task", "Needs a person", "group-a");
    const code = await refusedCode(
      board.applyAsAgent(
        { kind: "intervention", itemId: task.id, type: "approval", source: "agent", description: "Self approved" },
        bot("bot-lead"),
      ),
    );
    const detail = await Effect.runPromise(board.item(task.id));

    expect(code).toBe("error.slpc.approval");
    expect(detail?.item.approvedAt).toBeNull();
    expect(detail?.interventions).toEqual([]);
  });

  it("R-SW-09 a bot cannot start an item of a group before a person approved it, even when no roles are set", async () => {
    const board = await openBoard();
    const task = await personCreates("Task", "Unapproved", "group-a");
    const code = await refusedCode(
      board.applyAsAgent({ kind: "transition", itemId: task.id, state: "Active" }, bot("bot-peer")),
    );

    expect(code).toBe("error.slpc.notApproved");
  });

  it("R-SW-09 a person's approval lets a bot start the item", async () => {
    const board = await openBoard();
    await setRole(board, "bot-peer", "peer");
    await setRole(board, "bot-lead", "lead");
    const task = await personCreates("Task", "Approved task", "group-a");
    await Effect.runPromise(
      board.applyAsAgent({ kind: "assign", itemId: task.id, assignee: { agentId: "bot-peer" } }, bot("bot-lead")),
    );
    await approve(board, task.id);
    const started = await Effect.runPromise(
      board.applyAsAgent({ kind: "transition", itemId: task.id, state: "Active" }, bot("bot-peer")),
    );

    expect(started.item?.state).toBe("Active");
    expect(started.item?.approvedBy).toBe("you");
  });

  it("R-SW-09 an approval written by a person records the person as approver", async () => {
    const board = await openBoard();
    await setRole(board, "bot-peer", "peer");
    await setRole(board, "bot-qc", "qc");
    const task = await personCreates("Bug", "Approve me", "group-a");
    const result = await approve(board, task.id);

    expect(result.item?.approvedAt).not.toBeNull();
    expect(result.item?.approvedBy).toBe("you");
  });

  it("R-SW-09 a goal item may not be edited by a bot even though its role allows the edit", async () => {
    const board = await openBoard();
    await setRole(board, "bot-lead", "lead");
    const store = new SlpcStore(db, () => "2026-12-23T10:00:00.000Z");
    const goal = store.create({ type: "Feature", title: "Goal", channelId: "group-a", goal: true }, "you");
    const code = await refusedCode(
      board.applyAsAgent({ kind: "update", itemId: goal.id, title: "Renamed" }, bot("bot-lead")),
    );

    expect(code).toBe("error.slpc.locked");
  });
});

describe("R-SW-11 work items in a group", () => {
  it("R-SW-11 a bot's create in a group sets the group of the new item", async () => {
    const board = await openBoard();
    await setRole(board, "bot-peer", "peer");
    const result = await Effect.runPromise(
      board.applyAsAgent({ kind: "create", type: "Bug", title: "Grouped bug" }, bot("bot-peer")),
    );

    expect(result.item?.channelId).toBe("group-a");
  });

  it("R-SW-11 a child takes the group of its parent", async () => {
    const board = await openBoard();
    const parent = await personCreates("Bug", "Parent bug", "group-a");
    const child = await Effect.runPromise(
      board.applyAsAgent(
        { kind: "create", type: "Testcase", title: "Child case", parentId: parent.id },
        bot("bot-qc", "group-a"),
      ),
    );

    expect(child.item?.channelId).toBe("group-a");
    expect(child.item?.parentId).toBe(parent.id);
  });

  it("R-SW-11 a child cannot be made under a parent of another group", async () => {
    const board = await openBoard();
    await setRole(board, "bot-other", "qc", "group-b");
    const parent = await personCreates("Bug", "Group a parent", "group-a");
    const code = await refusedCode(
      board.applyAsAgent(
        { kind: "create", type: "Bug", title: "Wrong group child", parentId: parent.id },
        bot("bot-other", "group-b"),
      ),
    );

    expect(code).toBe("error.slpc.invalid");
  });

  it("R-SW-11 lists only the items of a group when the filter names it", async () => {
    const board = await openBoard();
    await personCreates("Task", "In group a", "group-a");
    await personCreates("Task", "In group b", "group-b");
    await personCreates("Task", "No group");

    const page = await Effect.runPromise(board.items({ filter: { channelId: "group-a" } }));

    expect(page.total).toBe(1);
    expect(page.items.map((item) => item.title)).toEqual(["In group a"]);
  });

  it("R-SW-11 shows the group, root task, approval and goal on the item detail", async () => {
    const board = await openBoard();
    const store = new SlpcStore(db, () => "2026-12-23T10:00:00.000Z");
    const item = store.create({ type: "Feature", title: "Detail", channelId: "group-a", goal: true }, "you");
    const detail = await Effect.runPromise(board.item(item.id));

    expect(detail?.item).toMatchObject({
      channelId: "group-a",
      goal: true,
      rootTaskId: null,
      approvedAt: null,
      taskOutcome: null,
      qcTaskId: null,
    });
  });

  it("R-SW-11 an edit of the title by a bot clears the approval and records it in the activity", async () => {
    const board = await openBoard();
    await setRole(board, "bot-lead", "lead");
    await setRole(board, "bot-peer", "peer");
    const task = await personCreates("Task", "Approved then edited", "group-a");
    await approve(board, task.id);
    const edited = await Effect.runPromise(
      board.applyAsAgent({ kind: "update", itemId: task.id, title: "Edited title" }, bot("bot-lead")),
    );
    const detail = await Effect.runPromise(board.item(task.id));

    expect(edited.item?.approvedAt).toBeNull();
    expect(edited.item?.approvedBy).toBeNull();
    expect(
      detail?.activity.some((entry) => entry.detail === "approval cleared" && entry.actor === "name-bot-lead"),
    ).toBe(true);
  });

  it("R-SW-11 an assignee change clears the approval too", async () => {
    const board = await openBoard();
    await setRole(board, "bot-lead", "lead");
    await setRole(board, "bot-peer", "peer");
    const task = await personCreates("Task", "Assigned later", "group-a");
    await approve(board, task.id);
    const assigned = await Effect.runPromise(
      board.applyAsAgent({ kind: "assign", itemId: task.id, assignee: { agentId: "bot-qc" } }, bot("bot-lead")),
    );

    expect(assigned.item?.approvedAt).toBeNull();
  });

  it("R-SW-11 a priority change keeps the approval", async () => {
    const board = await openBoard();
    await setRole(board, "bot-lead", "lead");
    await setRole(board, "bot-peer", "peer");
    const task = await personCreates("Task", "Priority only", "group-a");
    await approve(board, task.id);
    const changed = await Effect.runPromise(
      board.applyAsAgent({ kind: "update", itemId: task.id, priority: "P0" }, bot("bot-lead")),
    );

    expect(changed.item?.approvedAt).not.toBeNull();
  });

  it("R-SW-11 a change outside any group is not refused by the group rules", async () => {
    const board = await openBoard();
    const task = await personCreates("Task", "No group task");
    const started = await Effect.runPromise(
      board.applyAsAgent({ kind: "transition", itemId: task.id, state: "Active" }, bot("bot-peer", null)),
    );

    expect(started.item?.state).toBe("Active");
  });
});
