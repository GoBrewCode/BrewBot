// @vitest-environment node
import { DatabaseSync } from "node:sqlite";
import { Effect } from "effect";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { migrateBrewBotDatabase } from "../brewbot-database-schema";
import type { ChannelService } from "../channels/channel-service";
import { createSlpcBoard, type SlpcBoardHandle } from "./slpc-board";
import type { SlpcGroupPort, SlpcGroupTurn } from "./slpc-group-port";
import { slpcGroupPort } from "./slpc-group-port";
import { SlpcStore } from "./slpc-store";

const GROUP = "group-usage";
const CREATED = "2026-12-26T09:00:00.000Z";

let db: DatabaseSync;
let store: SlpcStore;
let board: SlpcBoardHandle | null = null;

beforeEach(() => {
  db = new DatabaseSync(":memory:");
  migrateBrewBotDatabase(db);
  db.prepare("INSERT INTO projection_channels(channel_id, channel_json) VALUES (?, ?)").run(GROUP, "{}");
  store = new SlpcStore(db, () => CREATED);
});

afterEach(async () => {
  if (board) await Effect.runPromise(board.close());
  board = null;
  db.close();
});

/** A group port that answers only what the usage path reads: the turns of the given task ids. */
function portWith(turns: SlpcGroupTurn[]): SlpcGroupPort {
  return {
    interruptedTask: () => null,
    turns: () => turns,
    // biome-ignore lint/nursery/noUnsafeTypeAssertion: the board reads only turns and interruptedTask from the port.
  } as unknown as SlpcGroupPort;
}

async function openBoard(
  turns: SlpcGroupTurn[],
  usage: (agentId: string, turnId: string, since: string) => { tokens: number; costUsd: number | null } | null,
) {
  board = await Effect.runPromise(
    createSlpcBoard({
      database: { connection: db },
      changed: () => {},
      now: () => new Date(CREATED),
      group: portWith(turns),
      usage,
    }),
  );
  return board;
}

function itemWithTasks(): number {
  const { id } = store.create(
    { type: "Task", title: "Usage item", acceptanceCriteria: "It runs", channelId: GROUP },
    "you",
  );
  store.setDispatch(id, "root-1", null);
  store.setQcTask(id, "qc-1");
  return id;
}

describe("R-RB-24 item usage", () => {
  it("R-RB-24 adds the tokens and cost of every turn of the item", async () => {
    const id = itemWithTasks();
    const usage = vi.fn((agentId: string, turnId: string) =>
      agentId === "peer" && turnId === "t1" ? { tokens: 1000, costUsd: 0.25 } : { tokens: 500, costUsd: 0.5 },
    );
    const board = await openBoard(
      [
        { agentId: "peer", turnId: "t1" },
        { agentId: "qc", turnId: "t2" },
      ],
      usage,
    );

    const detail = await Effect.runPromise(board.item(id));

    expect(detail?.usage).toEqual({ tokens: 1500, costUsd: 0.75 });
    expect(usage).toHaveBeenCalledWith("peer", "t1", CREATED);
    expect(usage).toHaveBeenCalledWith("qc", "t2", CREATED);
  });

  it("R-RB-24 shows a null cost when one turn has no price", async () => {
    const id = itemWithTasks();
    const board = await openBoard(
      [
        { agentId: "peer", turnId: "t1" },
        { agentId: "qc", turnId: "t2" },
      ],
      (agentId) => (agentId === "peer" ? { tokens: 800, costUsd: 0.1 } : { tokens: 200, costUsd: null }),
    );

    const detail = await Effect.runPromise(board.item(id));

    expect(detail?.usage).toEqual({ tokens: 1000, costUsd: null });
  });

  it("R-RB-24 hides usage when no turn has usage data", async () => {
    const id = itemWithTasks();
    const board = await openBoard([{ agentId: "peer", turnId: "t1" }], () => null);

    const detail = await Effect.runPromise(board.item(id));

    expect(detail).not.toBeNull();
    expect(detail).not.toHaveProperty("usage");
  });

  it("R-RB-24 hides usage when the item has no turns", async () => {
    const id = itemWithTasks();
    const usage = vi.fn(() => ({ tokens: 1, costUsd: 0 }));
    const board = await openBoard([], usage);

    const detail = await Effect.runPromise(board.item(id));

    expect(detail).not.toHaveProperty("usage");
    expect(usage).not.toHaveBeenCalled();
  });
});

describe("R-RB-24 turns of an item", () => {
  it("R-RB-24 reads only the turns of the item's task family, once per agent and turn", () => {
    const tasks = [
      { id: "root", parentTaskId: null },
      { id: "child", parentTaskId: "root" },
      { id: "other", parentTaskId: null },
    ];
    const assignments = [
      { taskId: "root", agentId: "peer", turnId: "t1" },
      { taskId: "child", agentId: "peer", turnId: "t2" },
      { taskId: "child", agentId: "peer", turnId: "t2" },
      { taskId: "root", agentId: "peer", turnId: null },
      { taskId: "other", agentId: "qc", turnId: "t9" },
    ];
    const channels = {
      store: { tasks: () => tasks, assignments: () => assignments },
      // biome-ignore lint/nursery/noUnsafeTypeAssertion: slpcGroupPort reads only store.tasks and store.assignments here.
    } as unknown as ChannelService;
    const port = slpcGroupPort(channels, () => ({ id: "you", name: "You" }));

    expect(port.turns(GROUP, ["root"])).toEqual([
      { agentId: "peer", turnId: "t1" },
      { agentId: "peer", turnId: "t2" },
    ]);
    expect(port.turns(GROUP, ["other"])).toEqual([{ agentId: "qc", turnId: "t9" }]);
  });
});
