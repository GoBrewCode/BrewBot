// @vitest-environment node
import { DatabaseSync } from "node:sqlite";
import {
  isSlpcFactoryRunPage,
  isSlpcFactorySeries,
  isSlpcFactorySummary,
  type SlpcFactoryInput,
} from "@brewbot/contracts/ipc";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { migrateBrewBotDatabase } from "../brewbot-database-schema";
import { type FactoryGroup, SlpcFactoryReader } from "./slpc-factory";
import { SlpcStore } from "./slpc-store";

const databases: DatabaseSync[] = [];
const CHANNEL = "factory-channel";
const NOW = "2026-12-22T12:00:00.000Z";
let db: DatabaseSync;
let store: SlpcStore;
let reader: SlpcFactoryReader;
let tick: number;

function at(offsetMinutes: number): string {
  return new Date(Date.parse("2026-12-22T09:00:00.000Z") + offsetMinutes * 60_000).toISOString();
}

function groupStub(): FactoryGroup {
  return {
    group: () => ({
      id: CHANNEL,
      name: "Factory",
      leadAgentId: "agent-lead",
      members: [{ agentId: "agent-peer-1", name: "Peer" }],
      archived: false,
    }),
    task: () => null,
    interruptedTask: () => null,
    turns: () => [],
  };
}

function changes(): number {
  return Number(db.prepare("SELECT total_changes() AS n").get()?.n);
}

beforeEach(() => {
  db = new DatabaseSync(":memory:");
  databases.push(db);
  migrateBrewBotDatabase(db);
  tick = 0;
  db.prepare("INSERT INTO projection_channels (channel_id, channel_json) VALUES (?, ?)").run(
    CHANNEL,
    JSON.stringify({ id: CHANNEL, name: "Factory" }),
  );
  store = new SlpcStore(db, () => at(tick++));
  reader = new SlpcFactoryReader({ store, now: () => NOW, group: groupStub(), usage: null });
});

afterEach(() => {
  for (const connection of databases.splice(0)) connection.close();
});

function seed() {
  const goal = store.create({ type: "Epic", title: "Goal", channelId: CHANNEL, goal: true }, "a");
  store.transition(goal.id, "Active", "a");
  const todo = store.create({ type: "Task", title: "Todo task", parentId: goal.id, channelId: CHANNEL }, "a");
  const doing = store.create({ type: "Task", title: "Doing task", parentId: goal.id, channelId: CHANNEL }, "a");
  store.assign(doing.id, { agentId: "agent-peer-1" }, "a");
  store.transition(doing.id, "Active", "a");
  const done = store.create({ type: "Task", title: "Done task", parentId: goal.id, channelId: CHANNEL }, "a");
  store.transition(done.id, "Active", "a");
  store.transition(done.id, "Resolved", "a");
  store.transition(done.id, "Closed", "a");
  const gone = store.create({ type: "Task", title: "Gone task", channelId: CHANNEL }, "a");
  store.transition(gone.id, "Removed", "a");
  db.prepare("UPDATE slpc_work_items SET approved_at = ?, approved_by = ? WHERE channel_id = ? AND goal = 0").run(
    at(0),
    "a",
    CHANNEL,
  );
  return { goal, todo, doing, done, gone };
}

const input: SlpcFactoryInput = { channelId: CHANNEL };

describe("R-BKD-01 factory summary", () => {
  it("R-BKD-01 counts the five columns and skips the goal and Removed items", () => {
    const { todo, doing, done } = seed();
    const summary = reader.summary(input);

    expect(isSlpcFactorySummary(summary)).toBe(true);
    expect(summary.columns).toEqual({ todo: 1, doing: 1, checking: 0, needsYou: 0, done: 1 });
    expect(summary.concurrency).toEqual({ running: 0, limit: null });
    expect(summary.doneToday).toBe(1);
    expect(summary.activity.length).toBeGreaterThan(0);
    expect(summary.activity.every((entry) => entry.detail.length <= 280)).toBe(true);
    expect(summary.columns.todo + summary.columns.doing + summary.columns.done).toBe([todo, doing, done].length);
  });

  it("R-BKD-01 lists the active agent with its current item and runtime", () => {
    const { doing } = seed();
    const summary = reader.summary(input);
    const agent = summary.agents.find((entry) => entry.agentId === "agent-peer-1");

    expect(summary.agentCount).toBe(1);
    expect(agent?.activeItemIds).toEqual([doing.id]);
    expect(agent?.currentItemId).toBe(doing.id);
    expect(agent?.activeSince).not.toBeNull();
    expect(summary.runtimeMs).toBeGreaterThan(0);
  });
});

describe("R-BKD-02 series and runs", () => {
  it("R-BKD-02 buckets created and done counts by hour and fills empty buckets", () => {
    seed();
    const series = reader.series({
      channelId: CHANNEL,
      from: at(-60),
      to: at(600),
      bucket: "hour",
    });

    expect(isSlpcFactorySeries(series)).toBe(true);
    expect(series.points.length).toBe(11);
    expect(series.points.reduce((sum, point) => sum + point.created, 0)).toBeGreaterThan(0);
    expect(series.points.reduce((sum, point) => sum + point.done, 0)).toBe(1);
  });

  it("R-BKD-02 rejects a range with no width or with too many points", () => {
    expect(() => reader.series({ channelId: CHANNEL, from: NOW, to: NOW, bucket: "hour" })).toThrow();
    expect(() =>
      reader.series({ channelId: CHANNEL, from: at(0), to: "2027-12-22T09:00:00.000Z", bucket: "hour" }),
    ).toThrow();
  });

  it("R-BKD-02 pages runs 50 per page and filters by state and agent", () => {
    for (let index = 0; index < 55; index++)
      store.create({ type: "Task", title: `Run ${index}`, channelId: CHANNEL }, "a");
    const first = reader.runs({ channelId: CHANNEL, page: 1 });
    const second = reader.runs({ channelId: CHANNEL, page: 2 });

    expect(isSlpcFactoryRunPage(first)).toBe(true);
    expect(first.items.length).toBe(50);
    expect(second.items.length).toBe(5);
    expect(first.total).toBe(55);
    expect(reader.runs({ channelId: CHANNEL, state: "queued" }).total).toBe(55);
    expect(reader.runs({ channelId: CHANNEL, state: "failed" }).total).toBe(0);
    expect(reader.runs({ channelId: CHANNEL, agentId: "agent-peer-1" }).total).toBe(0);
  });

  it("R-BKD-02 reports the review stage and round of each run", () => {
    const { doing } = seed();
    const run = reader.runs({ channelId: CHANNEL }).items.find((entry) => entry.itemId === doing.id);

    expect(run?.review).not.toBeNull();
    expect(run?.review?.round).toBeGreaterThanOrEqual(1);
  });
});

describe("R-BKD-03 read only", () => {
  it("R-BKD-03 does not change any SLPC row or state on read", () => {
    const { doing, todo } = seed();
    const before = changes();
    const itemsBefore = store.listItems({ channelId: CHANNEL }).items;

    reader.summary(input);
    reader.series({ channelId: CHANNEL, from: at(-60), to: at(600), bucket: "hour" });
    reader.runs({ channelId: CHANNEL, page: 1 });

    expect(changes()).toBe(before);
    expect(store.listItems({ channelId: CHANNEL }).items).toEqual(itemsBefore);
    expect(store.getItem(doing.id)?.item.state).toBe("Active");
    expect(store.getItem(todo.id)?.item.state).toBe("New");
  });
});

describe("R-BKD-04 contract guards", () => {
  it("R-BKD-04 accepts the summary, series and run page the reader returns", () => {
    seed();
    expect(isSlpcFactorySummary(reader.summary(input))).toBe(true);
    expect(isSlpcFactorySeries(reader.series({ channelId: CHANNEL, from: at(-60), to: at(60), bucket: "day" }))).toBe(
      true,
    );
    expect(isSlpcFactoryRunPage(reader.runs({ channelId: CHANNEL }))).toBe(true);
  });
});

describe("R-BKD-05 backend tests", () => {
  it("R-BKD-05 keeps the summary in the bounded shape the contract guard expects", () => {
    seed();
    const summary = reader.summary(input);
    expect(Object.keys(summary).sort()).toEqual(
      [
        "activity",
        "agentCount",
        "agents",
        "channelId",
        "columns",
        "concurrency",
        "doneToday",
        "generatedAt",
        "runtimeMs",
        "usage",
      ].sort(),
    );
  });
});

describe("R-MLT-02 the factory summary shows the live limit and queue", () => {
  it("R-MLT-02 reports the running count, the limit and the queued items of the channel", () => {
    const queue = [{ itemId: 7, position: 1, queuedAt: at(5), reason: "runningLimit" as const }];
    const live = new SlpcFactoryReader({
      store,
      now: () => NOW,
      group: groupStub(),
      usage: null,
      concurrency: () => ({ running: 2, limit: 2, queue }),
    });
    const summary = live.summary({ channelId: CHANNEL });
    expect(isSlpcFactorySummary(summary)).toBe(true);
    expect(summary.concurrency).toEqual({ running: 2, limit: 2, queue });
  });

  it("R-MLT-02 keeps the old shape with no limit and no queue when no live read is given", () => {
    const summary = reader.summary({ channelId: CHANNEL });
    expect(summary.concurrency.limit).toBeNull();
    expect(summary.concurrency.queue).toBeUndefined();
  });
});
