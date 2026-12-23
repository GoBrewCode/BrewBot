// @vitest-environment node
import { DatabaseSync } from "node:sqlite";
import { Effect } from "effect";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { migrateBrewBotDatabase } from "../brewbot-database-schema";
import { createSlpcBoard, type SlpcBoardHandle } from "../slpc-board/slpc-board";
import type { SlpcAgentCaller } from "../slpc-board/slpc-board-handle";
import { SlpcStore } from "../slpc-board/slpc-store";
import { handleSlpcBoardTool } from "./slpc-board-tool";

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
  db.prepare("INSERT INTO projection_channels (channel_id, channel_json) VALUES (?, ?)").run(
    "group-a",
    JSON.stringify({
      channelId: "group-a",
      members: ["bot-supervisor", "bot-lead", "bot-peer", "bot-qc"].map((agentId) => ({ agentId })),
    }),
  );
  db.prepare("INSERT INTO projection_channels (channel_id, channel_json) VALUES (?, ?)").run(
    "group-b",
    JSON.stringify({ channelId: "group-b", members: [{ agentId: "bot-outsider" }] }),
  );
});

afterEach(async () => {
  for (const board of boards.splice(0)) await Effect.runPromise(board.close());
  for (const connection of databases.splice(0)) connection.close();
});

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

async function setRoles(board: SlpcBoardHandle, roles: Record<string, "supervisor" | "lead" | "peer" | "qc">) {
  for (const [agentId, role] of Object.entries(roles)) {
    await Effect.runPromise(board.setRole({ channelId: "group-a", agentId, role }));
  }
}

function caller(agentId: string, channelId: string | null = "group-a"): SlpcAgentCaller {
  return { agentId, name: `name-${agentId}`, channelId };
}

async function call(tool: string, args: unknown, board: SlpcBoardHandle, who: SlpcAgentCaller) {
  const response = await Effect.runPromise(
    handleSlpcBoardTool(tool, args, { fromRemoteMember: false, externalChat: false, ...who }, board),
  );
  const body = z.record(z.string(), z.unknown()).parse(JSON.parse(response.contentItems[0]?.text ?? "{}"));
  return { success: response.success, body };
}

const idOf = (value: unknown) => z.object({ id: z.number() }).parse(value).id;

function groupItem(type: "Task" | "Bug" | "Feature" | "Testcase", title: string, channelId = "group-a") {
  const store = new SlpcStore(db, () => "2026-12-23T10:00:00.000Z");
  return store.create({ type, title, channelId }, "you");
}

describe("R-SW-09 the agent tool refuses people and chats outside the host", () => {
  for (const { tool, args } of [
    { tool: "slpc_list", args: {} },
    { tool: "slpc_create", args: { type: "Task", title: "From outside" } },
    { tool: "slpc_transition", args: { itemId: 1, state: "Active" } },
  ]) {
    it(`R-SW-09 ${tool} is refused for a remote member's message and for an external chat`, async () => {
      const board = await openBoard();
      for (const outside of [{ fromRemoteMember: true }, { externalChat: true }]) {
        const who = { fromRemoteMember: false, externalChat: false, ...caller("bot-lead"), ...outside };
        const response = await Effect.runPromise(handleSlpcBoardTool(tool, args, who, board));
        expect(response.success).toBe(false);
      }
      expect((await Effect.runPromise(board.items({}))).total).toBe(0);
    });
  }
});

describe("R-SW-09 the agent tool refuses approvals", () => {
  it("R-SW-09 the schema of slpc_intervention does not accept an approval", async () => {
    const board = await openBoard();
    const result = await call(
      "slpc_intervention",
      { itemId: null, type: "approval", source: "agent", description: "Approved by me" },
      board,
      caller("bot-lead"),
    );

    expect(result.success).toBe(false);
  });

  it("R-SW-09 the schema of slpc_intervention does not accept the human source", async () => {
    const board = await openBoard();
    const result = await call(
      "slpc_intervention",
      { itemId: null, type: "correction", source: "human", description: "Typed as a person" },
      board,
      caller("bot-lead"),
    );

    expect(result.success).toBe(false);
  });

  it("R-SW-09 a correction by a bot is recorded, and the activity names the bot", async () => {
    const board = await openBoard();
    await setRoles(board, { "bot-lead": "lead" });
    const task = groupItem("Task", "Corrected");
    const result = await call(
      "slpc_intervention",
      { itemId: task.id, type: "correction", source: "agent", description: "Wrong state" },
      board,
      caller("bot-lead"),
    );
    const detail = await Effect.runPromise(board.item(task.id));

    expect(result.success).toBe(true);
    expect(detail?.activity.some((entry) => entry.actor === "name-bot-lead" && entry.event === "intervention")).toBe(
      true,
    );
  });
});

describe("R-SW-09 the agent tool refuses a start that is not approved, for each role", () => {
  for (const role of ["supervisor", "lead", "peer", "qc"] as const) {
    it(`R-SW-09 a ${role} bot cannot start an unapproved Task in its group`, async () => {
      const board = await openBoard();
      await setRoles(board, { [`bot-${role}`]: role });
      const task = groupItem("Task", "Not yet approved");
      const result = await call("slpc_transition", { itemId: task.id, state: "Active" }, board, caller(`bot-${role}`));

      expect(result.success).toBe(false);
      expect(String(result.body.error ?? JSON.stringify(result.body))).toContain("error.slpc.notApproved");
    });
  }

  it("R-SW-09 a Bug in a group is not started by a bot before a person approves it", async () => {
    const board = await openBoard();
    await setRoles(board, { "bot-qc": "qc" });
    const bug = groupItem("Bug", "Unapproved bug");
    const result = await call("slpc_transition", { itemId: bug.id, state: "Active" }, board, caller("bot-qc"));

    expect(result.success).toBe(false);
    expect(JSON.stringify(result.body)).toContain("error.slpc.notApproved");
  });
});

describe("R-SW-09 the agent tool refuses a write that its role does not allow", () => {
  it("R-SW-09 a peer cannot create an Epic in its group", async () => {
    const board = await openBoard();
    await setRoles(board, { "bot-peer": "peer" });
    const result = await call("slpc_create", { type: "Epic", title: "Too big" }, board, caller("bot-peer"));

    expect(result.success).toBe(false);
    expect(JSON.stringify(result.body)).toContain("error.slpc.role");
  });

  it("R-SW-09 a qc bot cannot close a Task", async () => {
    const board = await openBoard();
    await setRoles(board, { "bot-qc": "qc", "bot-lead": "lead" });
    const task = groupItem("Task", "Resolved task");
    await call("slpc_assign", { itemId: task.id, assignee: { agentId: "bot-qc" } }, board, caller("bot-lead"));
    await Effect.runPromise(
      board.apply(
        { kind: "intervention", itemId: task.id, type: "approval", source: "human", description: "ok" },
        "you",
      ),
    );
    await call("slpc_transition", { itemId: task.id, state: "Active" }, board, caller("bot-qc"));
    await call("slpc_transition", { itemId: task.id, state: "Resolved" }, board, caller("bot-qc"));
    const result = await call("slpc_transition", { itemId: task.id, state: "Closed" }, board, caller("bot-qc"));

    expect(result.success).toBe(false);
    expect(JSON.stringify(result.body)).toContain("error.slpc.role");
  });

  it("R-SW-09 a supervisor may create a Feature in its group, and the item keeps the group", async () => {
    const board = await openBoard();
    await setRoles(board, { "bot-supervisor": "supervisor" });
    const result = await call("slpc_create", { type: "Feature", title: "Planned" }, board, caller("bot-supervisor"));
    const detail = await Effect.runPromise(board.item(idOf(result.body.item)));

    expect(result.success).toBe(true);
    expect(detail?.item.channelId).toBe("group-a");
  });
});

describe("R-SW-11 the agent tool and the group", () => {
  it("R-SW-11 slpc_list lists the caller's group by default", async () => {
    const board = await openBoard();
    groupItem("Task", "In group a");
    groupItem("Task", "In group b", "group-b");

    const result = await call("slpc_list", { page: 1 }, board, caller("bot-lead"));

    expect(result.body.total).toBe(1);
  });

  it("R-SW-11 an edit of the title by a lead clears the approval through the tool", async () => {
    const board = await openBoard();
    await setRoles(board, { "bot-lead": "lead", "bot-peer": "peer" });
    const task = groupItem("Task", "Approved then renamed");
    await Effect.runPromise(
      board.apply(
        { kind: "intervention", itemId: task.id, type: "approval", source: "human", description: "ok" },
        "you",
      ),
    );
    const result = await call("slpc_update", { itemId: task.id, title: "Renamed" }, board, caller("bot-lead"));
    const detail = await Effect.runPromise(board.item(task.id));

    expect(result.success).toBe(true);
    expect(detail?.item.approvedAt).toBeNull();
    expect(detail?.activity.some((entry) => entry.detail === "approval cleared")).toBe(true);
  });

  it("R-SW-11 a bot outside any group creates an item with no group", async () => {
    const board = await openBoard();
    const result = await call("slpc_create", { type: "Task", title: "Loose task" }, board, caller("bot-free", null));
    const detail = await Effect.runPromise(board.item(idOf(result.body.item)));

    expect(result.success).toBe(true);
    expect(detail?.item.channelId).toBeNull();
  });
});
