// @vitest-environment node
import { DatabaseSync } from "node:sqlite";
import { Effect } from "effect";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { migrateBrewBotDatabase } from "../brewbot-database-schema";
import { createSlpcBoard, type SlpcBoardHandle } from "./slpc-board";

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

async function openBoard(changed: () => void = () => {}) {
  const board = await Effect.runPromise(
    createSlpcBoard({
      database: { connection: db },
      changed,
      now: () => new Date(Date.UTC(2026, 11, 22, 10, 0, tick++)),
    }),
  );
  boards.push(board);
  return board;
}

describe("R-SB-06 SlpcBoard service", () => {
  it("R-SB-06 emits changed once per accepted change and not on reads", async () => {
    const changed = vi.fn();
    const board = await openBoard(changed);

    await Effect.runPromise(board.overview());
    await Effect.runPromise(board.items({}));
    await Effect.runPromise(board.item(1));
    expect(changed).not.toHaveBeenCalled();

    const applied = await Effect.runPromise(board.apply({ kind: "create", type: "Epic", title: "Epic demo" }, "you"));
    expect(changed).toHaveBeenCalledTimes(1);
    expect(applied.itemId).toEqual(expect.any(Number));
    expect(applied.item?.title).toBe("Epic demo");

    const overview = await Effect.runPromise(board.overview());
    expect(overview.stateCounts.New).toBe(1);
  });

  it("R-SB-08 overview carries the counts, the company bots and the counts of each department, and no item", async () => {
    const board = await openBoard();
    await Effect.runPromise(board.apply({ kind: "create", type: "Epic", title: "Epic demo" }, "you"));

    const overview = await Effect.runPromise(board.overview());

    expect(Object.keys(overview)).toEqual([
      "stateCounts",
      "pendingApproval",
      "supervisorAgentId",
      "chiefAgentId",
      "departments",
      "leaders",
    ]);
    expect(overview.stateCounts.New).toBe(1);
  });

  it("R-SB-06 refuses a wrong transition with error.slpc.transition and emits nothing", async () => {
    const changed = vi.fn();
    const board = await openBoard(changed);
    const epic = await Effect.runPromise(board.apply({ kind: "create", type: "Epic", title: "Epic demo" }, "you"));
    changed.mockClear();

    const failure = await Effect.runPromise(
      board.apply({ kind: "transition", itemId: epic.itemId ?? 0, state: "Closed" }, "you").pipe(Effect.flip),
    );

    expect(failure.code).toBe("error.slpc.transition");
    expect(changed).not.toHaveBeenCalled();
  });
});

describe("R-SB-07 SlpcBoard switch", () => {
  it("R-SW-10 is on by default, and turning it off keeps the stored items", async () => {
    const changed = vi.fn();
    const board = await openBoard(changed);
    expect(board.enabled()).toBe(true);
    expect(await Effect.runPromise(board.settings())).toEqual({ enabled: true });

    await Effect.runPromise(board.apply({ kind: "create", type: "Epic", title: "Epic demo" }, "you"));

    await Effect.runPromise(board.setSettings({ enabled: false }));
    expect(board.enabled()).toBe(false);
    expect(changed).toHaveBeenCalledTimes(2);
    const overview = await Effect.runPromise(board.overview());
    expect(overview.stateCounts.New).toBe(1);
  });
});
