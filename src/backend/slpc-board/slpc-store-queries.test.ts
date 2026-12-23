// @vitest-environment node
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { migrateBrewBotDatabase } from "../brewbot-database-schema";
import { SlpcStore, SlpcStoreError } from "./slpc-store";

const databases: DatabaseSync[] = [];
let db: DatabaseSync;
let store: SlpcStore;
let tick: number;

beforeEach(() => {
  db = new DatabaseSync(":memory:");
  databases.push(db);
  migrateBrewBotDatabase(db);
  tick = 0;
  store = new SlpcStore(db, () => new Date(Date.UTC(2026, 11, 22, 10, 0, tick++)).toISOString());
});

afterEach(() => {
  for (const connection of databases.splice(0)) connection.close();
});

describe("R-SB-05 listItems", () => {
  it("R-SB-05 hides Removed items by default and shows them when the state filter asks for Removed", () => {
    const kept = store.create({ type: "Task", title: "Task kept" }, "a");
    const gone = store.create({ type: "Task", title: "Task gone" }, "a");
    store.transition(gone.id, "Removed", "a");

    expect(store.listItems().items.map((item) => item.id)).toEqual([kept.id]);
    expect(store.listItems({ state: "Removed" }).items.map((item) => item.id)).toEqual([gone.id]);
  });

  it("R-SB-05 filters by state, type, role, parent, holder and title text", () => {
    const epic = store.create({ type: "Epic", title: "Epic demo" }, "a");
    const task = store.create({ type: "Task", title: "Login page", parentId: epic.id }, "a");
    const bug = store.create({ type: "Bug", title: "Login crash" }, "a");
    const story = store.create({ type: "User Story", title: "Export data" }, "a");
    store.assign(task.id, { agentId: "agent-peer-1" }, "a");
    store.transition(bug.id, "Active", "a");

    expect(store.listItems({ state: "Active" }).items.map((item) => item.id)).toEqual([bug.id]);
    expect(store.listItems({ type: "User Story" }).items.map((item) => item.id)).toEqual([story.id]);
    expect(store.listItems({ role: "qc" }).items.map((item) => item.id)).toEqual([bug.id]);
    expect(store.listItems({ role: "lead" }).items.map((item) => item.id)).toEqual([story.id]);
    expect(store.listItems({ role: "supervisor" }).items.map((item) => item.id)).toEqual([epic.id]);
    expect(store.listItems({ parentId: epic.id }).items.map((item) => item.id)).toEqual([task.id]);
    expect(store.listItems({ assigneeAgentId: "agent-peer-1" }).items.map((item) => item.id)).toEqual([task.id]);
    expect(store.listItems({ text: "login" }).items.map((item) => item.id)).toEqual([bug.id, task.id]);
  });

  it("R-SB-05 treats % and _ in the text filter as plain characters", () => {
    store.create({ type: "Task", title: "100% done" }, "a");
    store.create({ type: "Task", title: "100 done" }, "a");

    expect(store.listItems({ text: "100%" }).items.map((item) => item.title)).toEqual(["100% done"]);
    expect(store.listItems({ text: "_" }).items).toEqual([]);
  });

  it("R-SB-05 pages 50 items per page, newest first", () => {
    const ids: number[] = [];
    for (let index = 0; index < 55; index += 1) {
      ids.push(store.create({ type: "Task", title: `Task demo ${index}` }, "a").id);
    }

    const first = store.listItems({}, 1);
    const second = store.listItems({}, 2);

    expect(first).toMatchObject({ total: 55, page: 1 });
    expect(first.items).toHaveLength(50);
    expect(first.items[0]?.id).toBe(ids[54]);
    expect(second.items.map((item) => item.id)).toEqual(ids.slice(0, 5).reverse());
  });

  it("R-SB-05 refuses a page below 1", () => {
    expect(() => store.listItems({}, 0)).toThrow(SlpcStoreError);
  });
});

describe("R-SB-05 getItem", () => {
  it("R-SB-05 returns the item with its activity oldest first, its interventions and its children", () => {
    const epic = store.create({ type: "Epic", title: "Epic demo" }, "a");
    const task = store.create({ type: "Task", title: "Task demo", parentId: epic.id }, "a");
    store.transition(task.id, "Active", "agent-x");
    store.addIntervention(
      { workItemId: task.id, type: "approval", source: "reviewer", description: "Looks fine" },
      "b",
    );
    store.create({ type: "Task", title: "Task child", parentId: epic.id }, "a");

    const detail = store.getItem(epic.id);

    expect(detail?.item.id).toBe(epic.id);
    expect(detail?.children.map((child) => child.title)).toEqual(["Task child", "Task demo"]);
    const taskDetail = store.getItem(task.id);
    expect(taskDetail?.activity.map((event) => event.event)).toEqual(["updated", "state_changed", "intervention"]);
    expect(taskDetail?.activity.map((event) => event.createdAt)).toEqual(
      [...(taskDetail?.activity.map((event) => event.createdAt) ?? [])].sort(),
    );
    expect(taskDetail?.interventions).toEqual([expect.objectContaining({ type: "approval", source: "reviewer" })]);
  });

  it("R-SB-05 returns null for an item that does not exist", () => {
    expect(store.getItem(404)).toBeNull();
  });

  describe("R-SB-11 getItem allowed next states", () => {
    it("R-SB-11 getItem returns allowed next states for the current state of the item", () => {
      const task = store.create({ type: "Task", title: "Task demo" }, "a");
      expect(store.getItem(task.id)?.allowedNextStates).toEqual(["Active", "Removed"]);

      store.transition(task.id, "Active", "a");
      expect(store.getItem(task.id)?.allowedNextStates).toEqual(["Resolved", "Blocked", "Removed"]);

      store.transition(task.id, "Resolved", "a");
      expect(store.getItem(task.id)?.allowedNextStates).toEqual(["Closed", "Active"]);
    });

    it("R-SB-11 getItem returns no next states for a final state", () => {
      const task = store.create({ type: "Task", title: "Task final" }, "a");
      store.transition(task.id, "Removed", "a");
      expect(store.getItem(task.id)?.allowedNextStates).toEqual([]);
    });
  });
});

describe("R-SB-05 stateCounts", () => {
  it("R-SB-05 counts the items of every state, with zero for the empty ones", () => {
    const task = store.create({ type: "Task", title: "Task demo" }, "a");
    store.create({ type: "Task", title: "Task demo 2" }, "a");
    store.transition(task.id, "Active", "a");

    const counts = store.stateCounts();

    expect(counts).toEqual({ New: 1, Accepted: 0, Active: 1, Resolved: 0, Closed: 0, Blocked: 0, Removed: 0 });
  });
});

describe("R-SW-11 listItems child counts", () => {
  it("R-SW-11 counts done and total children for each parent, also when the children are on another page", () => {
    const epic = store.create({ type: "Epic", title: "Epic demo" }, "a");
    const closed = store.create({ type: "Task", title: "Done one", parentId: epic.id }, "a");
    store.create({ type: "Task", title: "Open one", parentId: epic.id }, "a");
    const gone = store.create({ type: "Task", title: "Removed one", parentId: epic.id }, "a");
    store.transition(closed.id, "Active", "a");
    store.transition(closed.id, "Resolved", "a");
    store.transition(closed.id, "Closed", "a");
    store.transition(gone.id, "Removed", "a");
    for (let index = 0; index < 50; index += 1) store.create({ type: "Task", title: `Filler ${index}` }, "a");

    const parent = store.listItems({ type: "Epic" }).items.find((item) => item.id === epic.id);
    expect(parent?.childTotal).toBe(2);
    expect(parent?.childDone).toBe(1);
    const leaf = store.listItems({ parentId: epic.id }).items.find((item) => item.id === closed.id);
    expect(leaf).toMatchObject({ childTotal: 0, childDone: 0 });
  });
});
