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
  // Each call is a later second, so created_at and updated_at order the rows.
  store = new SlpcStore(db, () => new Date(Date.UTC(2026, 11, 22, 10, 0, tick++)).toISOString());
});

afterEach(() => {
  for (const connection of databases.splice(0)) connection.close();
});

function activityEvents(itemId: number): string[] {
  return db
    .prepare("SELECT event FROM slpc_work_item_activity WHERE work_item_id = ? ORDER BY id")
    .all(itemId)
    .map((row) => String(row.event));
}

function countRows(table: string): number {
  return Number(db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get()?.n);
}

function expectStoreError(action: () => unknown, code: string): SlpcStoreError {
  try {
    action();
  } catch (error) {
    expect(error).toBeInstanceOf(SlpcStoreError);
    if (!(error instanceof SlpcStoreError)) throw error;
    expect(error.code).toBe(code);
    return error;
  }
  throw new Error(`Expected ${code}, but nothing was thrown.`);
}

describe("R-SB-04 create", () => {
  it("R-SB-04 creates a New item with P2 and writes an updated activity 'created'", () => {
    const item = store.create({ type: "Task", title: "Task demo" }, "agent-a");

    expect(item).toMatchObject({ type: "Task", title: "Task demo", state: "New", priority: "P2", parentId: null });
    expect(store.getItem(item.id)?.activity).toEqual([
      expect.objectContaining({ actor: "agent-a", event: "updated", detail: "created", oldState: null }),
    ]);
  });

  it("R-SB-04 refuses an empty title and a title over 200 characters, and writes nothing", () => {
    expectStoreError(() => store.create({ type: "Task", title: "   " }, "agent-a"), "error.slpc.invalid");
    expectStoreError(() => store.create({ type: "Task", title: "a".repeat(201) }, "agent-a"), "error.slpc.invalid");
    expect(countRows("slpc_work_items")).toBe(0);
    expect(countRows("slpc_work_item_activity")).toBe(0);
  });

  it("R-SB-04 refuses a severity on a type that is not a Bug", () => {
    expectStoreError(
      () => store.create({ type: "Task", title: "Task demo", severity: "High" }, "agent-a"),
      "error.slpc.invalid",
    );
    expect(store.create({ type: "Bug", title: "Bug demo", severity: "High" }, "agent-a").severity).toBe("High");
  });

  it("R-SB-04 refuses a parent that does not exist", () => {
    expectStoreError(
      () => store.create({ type: "Task", title: "Task demo", parentId: 999 }, "agent-a"),
      "error.slpc.missing",
    );
    expect(countRows("slpc_work_items")).toBe(0);
  });

  it("R-SB-04 refuses an actor that is empty", () => {
    expectStoreError(() => store.create({ type: "Task", title: "Task demo" }, ""), "error.slpc.invalid");
  });
});

describe("R-SB-04 update", () => {
  it("R-SB-04 writes an updated activity that lists the changed fields", () => {
    const item = store.create({ type: "Task", title: "Task demo" }, "agent-a");

    const updated = store.update(item.id, { title: "Task demo 2", priority: "P0" }, "agent-b");

    expect(updated).toMatchObject({ title: "Task demo 2", priority: "P0" });
    const last = store.getItem(item.id)?.activity.at(-1);
    expect(last).toMatchObject({ actor: "agent-b", event: "updated", detail: "title, priority" });
  });

  it("R-SB-04 writes nothing when no field changes", () => {
    const item = store.create({ type: "Task", title: "Task demo" }, "agent-a");

    store.update(item.id, { title: "Task demo" }, "agent-a");

    expect(activityEvents(item.id)).toEqual(["updated"]);
  });

  it("R-SB-04 refuses a parent that makes a cycle, and an item that is its own parent", () => {
    const epic = store.create({ type: "Epic", title: "Epic demo" }, "agent-a");
    const feature = store.create({ type: "Feature", title: "Feature demo", parentId: epic.id }, "agent-a");

    expectStoreError(() => store.update(epic.id, { parentId: feature.id }, "agent-a"), "error.slpc.invalid");
    expectStoreError(() => store.update(epic.id, { parentId: epic.id }, "agent-a"), "error.slpc.invalid");
    expect(store.getItem(epic.id)?.item.parentId).toBeNull();
  });

  it("R-SB-04 refuses a missing item", () => {
    expectStoreError(() => store.update(42, { title: "x" }, "agent-a"), "error.slpc.missing");
  });

  it("R-SB-04 refuses a severity change on a non-Bug item", () => {
    const item = store.create({ type: "Task", title: "Task demo" }, "agent-a");

    expectStoreError(() => store.update(item.id, { severity: "Low" }, "agent-a"), "error.slpc.invalid");
  });
});

describe("R-SB-04 assign", () => {
  it("R-SB-04 writes an assigned activity when the holder changes", () => {
    const item = store.create({ type: "Task", title: "Task demo" }, "agent-a");

    const assigned = store.assign(item.id, { agentId: "agent-peer-1" }, "agent-lead");

    expect(assigned).toMatchObject({ assigneeAgentId: "agent-peer-1", assigneeLabel: null });
    expect(store.getItem(item.id)?.activity.at(-1)).toMatchObject({
      event: "assigned",
      actor: "agent-lead",
      detail: "agent:agent-peer-1",
    });
  });

  it("R-SB-04 stores a label for a person outside the app and clears the agent", () => {
    const item = store.create({ type: "Task", title: "Task demo" }, "agent-a");
    store.assign(item.id, { agentId: "agent-peer-1" }, "agent-a");

    const assigned = store.assign(item.id, { label: "Demo person" }, "agent-a");

    expect(assigned).toMatchObject({ assigneeAgentId: null, assigneeLabel: "Demo person" });
  });

  it("R-SB-04 writes nothing when the same holder is set again, and clears the holder with null", () => {
    const item = store.create({ type: "Task", title: "Task demo" }, "agent-a");
    store.assign(item.id, { agentId: "agent-peer-1" }, "agent-a");
    store.assign(item.id, { agentId: "agent-peer-1" }, "agent-a");
    expect(activityEvents(item.id).filter((event) => event === "assigned")).toHaveLength(1);

    const cleared = store.assign(item.id, null, "agent-a");

    expect(cleared).toMatchObject({ assigneeAgentId: null, assigneeLabel: null });
    expect(store.getItem(item.id)?.activity.at(-1)?.detail).toBe("unassigned");
  });
});

describe("R-SB-04 transition", () => {
  it("R-SB-04 moves New to Active, writes state_changed with old and new state, and updates updated_at", () => {
    const item = store.create({ type: "Task", title: "Task demo" }, "agent-a");

    const moved = store.transition(item.id, "Active", "agent-b");

    expect(moved.state).toBe("Active");
    expect(moved.updatedAt > item.updatedAt).toBe(true);
    expect(store.getItem(item.id)?.activity.at(-1)).toMatchObject({
      event: "state_changed",
      oldState: "New",
      newState: "Active",
      actor: "agent-b",
    });
  });

  it("R-SB-04 writes nothing when the state is the same", () => {
    const item = store.create({ type: "Task", title: "Task demo" }, "agent-a");

    const same = store.transition(item.id, "New", "agent-b");

    expect(same).toEqual(item);
    expect(activityEvents(item.id)).toEqual(["updated"]);
  });

  it("R-SB-04 refuses a move the rules do not allow, with the allowed states", () => {
    const item = store.create({ type: "Task", title: "Task demo" }, "agent-a");

    const error = expectStoreError(() => store.transition(item.id, "Closed", "agent-b"), "error.slpc.transition");

    expect(error.allowed).toEqual(["Active", "Removed"]);
    expect(store.getItem(item.id)?.item.state).toBe("New");
    expect(activityEvents(item.id)).toEqual(["updated"]);
  });

  it("R-SB-04 refuses a move out of Closed", () => {
    const item = store.create({ type: "Task", title: "Task demo" }, "agent-a");
    store.transition(item.id, "Active", "agent-a");
    store.transition(item.id, "Resolved", "agent-a");
    store.transition(item.id, "Closed", "agent-a");

    const error = expectStoreError(() => store.transition(item.id, "Active", "agent-a"), "error.slpc.transition");

    expect(error.allowed).toEqual([]);
  });

  it("R-SB-04 refuses an unknown state", () => {
    const item = store.create({ type: "Task", title: "Task demo" }, "agent-a");

    expectStoreError(() => store.transition(item.id, JSON.parse('"Done"'), "agent-a"), "error.slpc.invalid");
  });
});

describe("R-SB-04 addIntervention", () => {
  it("R-SB-04 writes an intervention activity when the intervention has a work item", () => {
    const item = store.create({ type: "Task", title: "Task demo" }, "agent-a");

    const intervention = store.addIntervention(
      { workItemId: item.id, type: "correction", source: "human", description: "Narrow the scope" },
      "agent-b",
    );

    expect(intervention).toMatchObject({ workItemId: item.id, type: "correction", source: "human", impact: "" });
    expect(activityEvents(item.id)).toEqual(["updated", "intervention"]);
  });

  it("R-SB-04 stores an intervention with no work item and writes no activity", () => {
    const intervention = store.addIntervention(
      { type: "escalation", source: "ci", description: "Build broke" },
      "agent-b",
    );

    expect(intervention.workItemId).toBeNull();
    expect(countRows("slpc_work_item_activity")).toBe(0);
  });

  it("R-SB-04 refuses a missing work item, an empty description and a value outside its list", () => {
    expectStoreError(
      () => store.addIntervention({ workItemId: 9, type: "override", source: "human", description: "x" }, "a"),
      "error.slpc.missing",
    );
    expectStoreError(
      () => store.addIntervention({ type: "override", source: "human", description: "  " }, "a"),
      "error.slpc.invalid",
    );
    expectStoreError(
      () => store.addIntervention({ type: JSON.parse('"praise"'), source: "human", description: "x" }, "a"),
      "error.slpc.invalid",
    );
    expect(countRows("slpc_interventions")).toBe(0);
  });
});

describe("R-SB-04 addIntake", () => {
  it("R-SB-04 creates a New work item and links it to the intake", () => {
    const result = store.addIntake(
      { workType: "Task", summary: "Demo request", lane: "tiny", createItem: true },
      "agent-a",
    );

    expect(result.item).toMatchObject({ type: "Task", title: "Demo request", state: "New" });
    expect(result.intake).toMatchObject({
      workType: "Task",
      summary: "Demo request",
      lane: "tiny",
      workItemId: result.item?.id,
    });
  });

  it("R-SB-04 keeps only the intake when createItem is false", () => {
    const result = store.addIntake({ workType: "Bug", summary: "Demo bug", lane: "high_risk", createItem: false }, "a");

    expect(result.item).toBeNull();
    expect(result.intake.workItemId).toBeNull();
    expect(countRows("slpc_work_items")).toBe(0);
  });

  it("R-SB-04 keeps the full summary as description when it is longer than the title", () => {
    const summary = "s".repeat(250);

    const result = store.addIntake({ workType: "Task", summary, lane: "normal", createItem: true }, "agent-a");

    expect(result.item?.title).toHaveLength(200);
    expect(result.item?.description).toBe(summary);
  });

  it("R-SB-04 refuses a parent that does not exist and writes neither the item nor the intake", () => {
    expectStoreError(
      () =>
        store.addIntake(
          { workType: "Task", summary: "Demo", lane: "normal", createItem: true, parentId: 77 },
          "agent-a",
        ),
      "error.slpc.missing",
    );
    expect(countRows("slpc_work_items")).toBe(0);
    expect(countRows("slpc_intakes")).toBe(0);
  });

  it("R-SB-04 refuses a parent when createItem is false, and an empty summary", () => {
    expectStoreError(
      () => store.addIntake({ workType: "Task", summary: "Demo", lane: "normal", createItem: false, parentId: 1 }, "a"),
      "error.slpc.invalid",
    );
    expectStoreError(
      () => store.addIntake({ workType: "Task", summary: "", lane: "normal", createItem: false }, "a"),
      "error.slpc.invalid",
    );
  });
});

describe("R-SB-04 rollback", () => {
  it("R-SB-04 leaves no item behind when the activity write fails after the item is inserted", () => {
    db.exec(`CREATE TEMP TRIGGER fail_activity BEFORE INSERT ON slpc_work_item_activity
      BEGIN SELECT RAISE(ABORT, 'fixture failure'); END;`);

    expect(() => store.create({ type: "Task", title: "Task demo" }, "agent-a")).toThrow("fixture failure");

    expect(countRows("slpc_work_items")).toBe(0);
    db.exec("DROP TRIGGER fail_activity");
  });

  it("R-SB-04 leaves no intake behind when the work item of the intake cannot be written", () => {
    db.exec(`CREATE TEMP TRIGGER fail_activity BEFORE INSERT ON slpc_work_item_activity
      BEGIN SELECT RAISE(ABORT, 'fixture failure'); END;`);

    expect(() =>
      store.addIntake({ workType: "Task", summary: "Demo", lane: "normal", createItem: true }, "agent-a"),
    ).toThrow("fixture failure");

    expect(countRows("slpc_work_items")).toBe(0);
    expect(countRows("slpc_intakes")).toBe(0);
    db.exec("DROP TRIGGER fail_activity");
  });
});

describe("search", () => {
  it("finds an item by its number, and by words in the title, the description or the criteria", () => {
    const menu = store.create(
      {
        type: "Task",
        title: "Write the lunch menu",
        description: "Prices in euro",
        acceptanceCriteria: "R-MENU-01 ok",
      },
      "you",
    );
    store.create({ type: "Task", title: `Copy of 100% ${menu.id}` }, "you");
    const found = (text: string) => store.listItems({ text }).items.map((item) => item.id);

    expect(found(`#${menu.id}`)).toEqual([menu.id]);
    expect(found("menu lunch")).toEqual([menu.id]);
    expect(found("euro r-menu-01")).toEqual([menu.id]);
    expect(found("menu missing")).toEqual([]);
    expect(found("%")).toHaveLength(1);
    expect(found(`${menu.id}`)).toContain(menu.id);
  });
});
