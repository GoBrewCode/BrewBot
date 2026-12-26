// @vitest-environment node
import { DatabaseSync } from "node:sqlite";
import { Effect } from "effect";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { migrateBrewBotDatabase } from "../brewbot-database-schema";
import { createSlpcBoard, type SlpcBoardHandle } from "../slpc-board/slpc-board";
import { handleSlpcBoardTool, SLPC_TOOL_DEFINITIONS, SLPC_TOOL_NAMES } from "./slpc-board-tool";

const databases: DatabaseSync[] = [];
const boards: SlpcBoardHandle[] = [];
let db: DatabaseSync;
let tick: number;

beforeEach(() => {
  db = new DatabaseSync(":memory:");
  databases.push(db);
  migrateBrewBotDatabase(db);
  tick = 0;
});

afterEach(async () => {
  for (const board of boards.splice(0)) await Effect.runPromise(board.close());
  for (const connection of databases.splice(0)) connection.close();
});

async function openBoard(enabled = true) {
  const board = await Effect.runPromise(
    createSlpcBoard({
      database: { connection: db },
      changed: () => {},
      now: () => new Date(Date.UTC(2026, 11, 22, 10, 0, tick++)),
    }),
  );
  boards.push(board);
  await Effect.runPromise(board.setSettings({ enabled }));
  return board;
}

async function call(tool: string, args: unknown, board: SlpcBoardHandle | null, actor = "peer-demo") {
  const response = await Effect.runPromise(
    handleSlpcBoardTool(
      tool,
      args,
      { agentId: actor, name: actor, channelId: null, fromRemoteMember: false, externalChat: false },
      board,
    ),
  );
  const body = z.record(z.string(), z.unknown()).parse(JSON.parse(response.contentItems[0]?.text ?? "{}"));
  return { success: response.success, body };
}

const idOf = (value: unknown) => z.object({ id: z.number() }).parse(value).id;

async function createTask(board: SlpcBoardHandle, title = "Task demo") {
  const result = await call("slpc_create", { type: "Task", title }, board);
  return idOf(result.body.item);
}

describe("R-SB-09 agent tool registry", () => {
  it("R-SB-09 registers the ten slpc tools", () => {
    expect([...SLPC_TOOL_NAMES].sort()).toEqual(
      [
        "slpc_list",
        "slpc_show",
        "slpc_create",
        "slpc_goal",
        "slpc_update",
        "slpc_transition",
        "slpc_assign",
        "slpc_intervention",
        "slpc_verdict",
        "slpc_intake",
      ].sort(),
    );
    expect(SLPC_TOOL_DEFINITIONS).toHaveLength(10);
  });
});

describe("R-SB-09 slpc tools", () => {
  it("R-SB-09 slpc_list returns a page of items with the filter applied", async () => {
    const board = await openBoard();
    await createTask(board, "Task demo one");
    await createTask(board, "Task demo two");
    const result = await call("slpc_list", { type: "Task", page: 1 }, board);
    expect(result.success).toBe(true);
    expect(result.body.total).toBe(2);
    expect(result.body.items).toHaveLength(2);
  });

  it("R-SB-09 slpc_show returns the item detail and error.slpc.missing for an unknown id", async () => {
    const board = await openBoard();
    const id = await createTask(board);
    const found = await call("slpc_show", { itemId: id }, board);
    expect(found.success).toBe(true);
    expect(found.body.item).toMatchObject({ id });
    const missing = await call("slpc_show", { itemId: 9999 }, board);
    expect(missing.success).toBe(false);
    expect(String(missing.body.error)).toContain("error.slpc.missing");
  });

  it("R-SB-09 slpc_create creates an item of the given type", async () => {
    const board = await openBoard();
    const result = await call("slpc_create", { type: "Task", title: "Task demo", priority: "P1" }, board);
    expect(result.success).toBe(true);
    expect(result.body.item).toMatchObject({ type: "Task", title: "Task demo", priority: "P1", state: "New" });
  });

  it("R-SB-09 slpc_update changes only the given fields", async () => {
    const board = await openBoard();
    const id = await createTask(board);
    const result = await call("slpc_update", { itemId: id, description: "Desc demo" }, board);
    expect(result.success).toBe(true);
    expect(result.body.item).toMatchObject({ id, title: "Task demo", description: "Desc demo" });
  });

  it("R-SB-09 slpc_transition moves an item along an allowed edge", async () => {
    const board = await openBoard();
    const id = await createTask(board);
    const result = await call("slpc_transition", { itemId: id, state: "Active" }, board);
    expect(result.success).toBe(true);
    expect(result.body.item).toMatchObject({ id, state: "Active" });
  });

  it("R-SB-09 slpc_transition refuses a move the type does not allow and lists the allowed states", async () => {
    const board = await openBoard();
    const id = await createTask(board);
    const result = await call("slpc_transition", { itemId: id, state: "Closed" }, board);
    expect(result.success).toBe(false);
    expect(String(result.body.error)).toContain("error.slpc.transition");
    expect(String(result.body.error)).toContain("Allowed next states: Active, Removed.");
    const after = await Effect.runPromise(board.item(id));
    expect(after?.item.state).toBe("New");
  });

  it("R-SB-09 slpc_assign sets an agent id or a label and clears with null", async () => {
    const board = await openBoard();
    const id = await createTask(board);
    const byAgent = await call("slpc_assign", { itemId: id, assignee: { agentId: "agent-demo" } }, board);
    expect(byAgent.body.item).toMatchObject({ assigneeAgentId: "agent-demo", assigneeLabel: null });
    const byLabel = await call("slpc_assign", { itemId: id, assignee: { label: "Label demo" } }, board);
    expect(byLabel.body.item).toMatchObject({ assigneeAgentId: null, assigneeLabel: "Label demo" });
    const cleared = await call("slpc_assign", { itemId: id, assignee: null }, board);
    expect(cleared.body.item).toMatchObject({ assigneeAgentId: null, assigneeLabel: null });
  });

  it("R-SB-09 slpc_intervention records an intervention on an item", async () => {
    const board = await openBoard();
    const id = await createTask(board);
    const result = await call(
      "slpc_intervention",
      { itemId: id, type: "correction", source: "agent", description: "Fix demo" },
      board,
    );
    expect(result.success).toBe(true);
    const detail = await Effect.runPromise(board.item(id));
    expect(detail?.interventions.map((entry) => entry.description)).toContain("Fix demo");
  });

  it("R-SB-09 slpc_intake records an intake and can create its item", async () => {
    const board = await openBoard();
    const result = await call(
      "slpc_intake",
      { workType: "Task", summary: "Intake demo", lane: "tiny", createItem: true },
      board,
    );
    expect(result.success).toBe(true);
    expect(result.body.item).toMatchObject({ type: "Task", title: expect.any(String) });
    const items = await Effect.runPromise(board.items({ filter: {}, page: 1 }));
    expect(items.total).toBe(1);
  });
});

describe("R-SB-09 switch, input and actor", () => {
  it("R-SB-09 a switched-off board returns error.slpc.off and does not change data", async () => {
    const board = await openBoard(false);
    const result = await call("slpc_create", { type: "Task", title: "Task demo" }, board);
    expect(result.success).toBe(false);
    expect(String(result.body.error)).toContain("error.slpc.off");
    const items = await Effect.runPromise(board.items({ filter: {}, page: 1 }));
    expect(items.total).toBe(0);
  });

  it("R-SB-09 a null board returns error.slpc.off", async () => {
    const result = await call("slpc_list", {}, null);
    expect(result.success).toBe(false);
    expect(String(result.body.error)).toContain("error.slpc.off");
  });

  it("R-SB-09 invalid input returns error.slpc.invalid and does not throw", async () => {
    const board = await openBoard();
    const result = await call("slpc_create", { type: "NotAType", title: "Task demo" }, board);
    expect(result.success).toBe(false);
    expect(String(result.body.error)).toContain("error.slpc.invalid");
    const overlong = await call("slpc_create", { type: "Task", title: "x".repeat(201) }, board);
    expect(String(overlong.body.error)).toContain("error.slpc.invalid");
  });

  it("R-SB-09 the activity log names the agent that called the tool", async () => {
    const board = await openBoard();
    const response = await call("slpc_create", { type: "Task", title: "Task demo" }, board, "agent-demo-name");
    const id = idOf(response.body.item);
    const detail = await Effect.runPromise(board.item(id));
    expect(detail?.activity.some((entry) => entry.actor === "agent-demo-name")).toBe(true);
  });
});

describe("R-FLOW-01 slpc_verdict tool", () => {
  it("R-FLOW-01 slpc_verdict refuses empty evidence and an unknown result", async () => {
    const board = await openBoard();
    const id = await createTask(board);
    expect(
      (await call("slpc_verdict", { itemId: id, result: "pass", evidence: "   " }, board, "qc-demo")).success,
    ).toBe(false);
    expect(
      (await call("slpc_verdict", { itemId: id, result: "maybe", evidence: "ok" }, board, "qc-demo")).success,
    ).toBe(false);
  });

  it("R-FLOW-01 slpc_verdict from a caller without the qc role is refused with error.slpc.role", async () => {
    const board = await openBoard();
    const id = await createTask(board);
    const response = await call(
      "slpc_verdict",
      { itemId: id, result: "pass", evidence: "R-A-01 PASS" },
      board,
      "peer-demo",
    );
    expect(response.success).toBe(false);
    expect(JSON.stringify(response.body)).toContain("error.slpc.role");
  });

  it("R-FLOW-01 slpc_verdict from a bot with no group role is refused and writes no verdict note", async () => {
    const board = await openBoard();
    const id = await createTask(board);
    const response = await call(
      "slpc_verdict",
      { itemId: id, result: "pass", evidence: "R-A-01 PASS" },
      board,
      "qc-demo",
    );
    expect(response.success).toBe(false);
    expect(JSON.stringify(response.body)).toContain("error.slpc.role");
    expect((await Effect.runPromise(board.item(id)))?.activity.some((entry) => entry.detail.startsWith("qc "))).toBe(
      false,
    );
  });
});
