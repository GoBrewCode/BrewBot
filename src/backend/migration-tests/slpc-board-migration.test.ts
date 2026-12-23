// @vitest-environment node
import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it } from "vitest";
import { LATEST_SCHEMA_VERSION, migrateBrewBotDatabase } from "../brewbot-database-schema";

const databases: DatabaseSync[] = [];
afterEach(() => {
  for (const db of databases.splice(0)) db.close();
});

const NOW = "2026-12-22T10:00:00.000Z";

// Database migrated through `version`, the way crm-migration.test.ts builds its fixtures.
function databaseAt(version: number): DatabaseSync {
  const db = new DatabaseSync(":memory:");
  databases.push(db);
  db.exec("CREATE TABLE schema_migrations(version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL)");
  db.exec(`CREATE TEMP TRIGGER stop_at_version BEFORE INSERT ON schema_migrations WHEN new.version > ${version}
    BEGIN SELECT RAISE(ABORT, 'fixture stop'); END;`);
  expect(() => migrateBrewBotDatabase(db)).toThrow(`migration to version ${version + 1} failed`);
  db.exec("DROP TRIGGER stop_at_version");
  return db;
}

function databaseAt87WithOldData(): DatabaseSync {
  const db = databaseAt(87);
  db.prepare(`INSERT INTO projection_agent_memories
    (memory_id, agent_id, text, normalized_text, origin, source_turn_id, created_at, updated_at, last_event_sequence)
    VALUES ('memory-1', 'chief', 'Old memory', 'old memory', 'manual', NULL, '2026-01-01', '2026-01-01', 2)`).run();
  return db;
}

interface ItemValues {
  type?: string;
  title?: string;
  parent_id?: number | null;
  severity?: string | null;
}

function insertItem(db: DatabaseSync, values: ItemValues = {}): number {
  const result = db
    .prepare(
      "INSERT INTO slpc_work_items (type, title, parent_id, severity, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
    )
    .run(
      values.type ?? "Task",
      values.title ?? "Task demo",
      values.parent_id ?? null,
      values.severity ?? null,
      NOW,
      NOW,
    );
  return Number(result.lastInsertRowid);
}

function columnNames(db: DatabaseSync, table: string): string[] {
  return db
    .prepare(`PRAGMA table_info(${table})`)
    .all()
    .map((row) => String(row.name));
}

function indexNames(db: DatabaseSync, table: string): string[] {
  return db
    .prepare(`PRAGMA index_list(${table})`)
    .all()
    .map((row) => String(row.name));
}

describe("R-SB-01 slpc_work_items migration", () => {
  it("R-SB-01 creates the work item table with every column and the latest schema version", () => {
    const db = databaseAt87WithOldData();
    migrateBrewBotDatabase(db);

    expect(columnNames(db, "slpc_work_items")).toEqual([
      "id",
      "type",
      "title",
      "description",
      "acceptance_criteria",
      "state",
      "priority",
      "severity",
      "parent_id",
      "assignee_agent_id",
      "assignee_label",
      "worktree_path",
      "worktree_branch",
      "spec_path",
      "created_at",
      "updated_at",
      "channel_id",
      "root_task_id",
      "approved_at",
      "approved_by",
      "goal",
      "task_outcome",
      "qc_task_id",
    ]);
    expect(db.prepare("SELECT MAX(version) AS version FROM schema_migrations").get()).toEqual({
      version: LATEST_SCHEMA_VERSION,
    });
    expect(LATEST_SCHEMA_VERSION).toBe(92);
  });

  it("R-SB-01 defaults the state to New and the priority to P2", () => {
    const db = databaseAt87WithOldData();
    migrateBrewBotDatabase(db);
    const id = insertItem(db);

    expect(db.prepare("SELECT state, priority FROM slpc_work_items WHERE id = ?").get(id)).toEqual({
      state: "New",
      priority: "P2",
    });
  });

  it("R-SB-01 rejects a type, state, priority or severity outside its list", () => {
    const db = databaseAt87WithOldData();
    migrateBrewBotDatabase(db);

    expect(() => insertItem(db, { type: "Saga" })).toThrow();
    expect(() =>
      db
        .prepare(
          "INSERT INTO slpc_work_items (type, title, state, created_at, updated_at) VALUES ('Task', 'x', 'Done', ?, ?)",
        )
        .run(NOW, NOW),
    ).toThrow();
    expect(() =>
      db
        .prepare(
          "INSERT INTO slpc_work_items (type, title, priority, created_at, updated_at) VALUES ('Task', 'x', 'P9', ?, ?)",
        )
        .run(NOW, NOW),
    ).toThrow();
    expect(() => insertItem(db, { type: "Task", severity: "High" })).toThrow();
    expect(() => insertItem(db, { type: "Bug", severity: "Fatal" })).toThrow();
    expect(insertItem(db, { type: "Bug", severity: "Critical" })).toBeGreaterThan(0);
  });

  it("R-SB-01 rejects a title that is empty or longer than 200 characters", () => {
    const db = databaseAt87WithOldData();
    migrateBrewBotDatabase(db);

    expect(() => insertItem(db, { title: "" })).toThrow();
    expect(() => insertItem(db, { title: "a".repeat(201) })).toThrow();
    expect(insertItem(db, { title: "a".repeat(200) })).toBeGreaterThan(0);
  });

  it("R-SB-01 sets the parent of a child to NULL when the parent is deleted", () => {
    const db = databaseAt87WithOldData();
    migrateBrewBotDatabase(db);
    const epic = insertItem(db, { type: "Epic", title: "Epic demo" });
    const task = insertItem(db, { parent_id: epic });

    db.prepare("DELETE FROM slpc_work_items WHERE id = ?").run(epic);

    expect(db.prepare("SELECT parent_id FROM slpc_work_items WHERE id = ?").get(task)).toEqual({ parent_id: null });
  });

  it("R-SB-01 creates the indexes on state, type, parent and assignee", () => {
    const db = databaseAt87WithOldData();
    migrateBrewBotDatabase(db);

    expect(indexNames(db, "slpc_work_items")).toEqual(
      expect.arrayContaining([
        "slpc_work_items_state",
        "slpc_work_items_type",
        "slpc_work_items_parent",
        "slpc_work_items_assignee_agent",
      ]),
    );
  });

  it("R-SB-01 keeps the data of the other tables", () => {
    const db = databaseAt87WithOldData();
    migrateBrewBotDatabase(db);

    expect(db.prepare("SELECT text FROM projection_agent_memories WHERE memory_id = 'memory-1'").get()).toEqual({
      text: "Old memory",
    });
  });
});

describe("R-SB-02 activity, intervention and intake tables", () => {
  it("R-SB-02 creates the three tables with their columns", () => {
    const db = databaseAt87WithOldData();
    migrateBrewBotDatabase(db);

    expect(columnNames(db, "slpc_work_item_activity")).toEqual([
      "id",
      "work_item_id",
      "actor",
      "event",
      "old_state",
      "new_state",
      "detail",
      "created_at",
    ]);
    expect(columnNames(db, "slpc_interventions")).toEqual([
      "id",
      "work_item_id",
      "type",
      "source",
      "description",
      "impact",
      "created_at",
    ]);
    expect(columnNames(db, "slpc_intakes")).toEqual([
      "id",
      "work_type",
      "summary",
      "lane",
      "work_item_id",
      "created_at",
    ]);
  });

  it("R-SB-02 deletes the activity of a work item with it", () => {
    const db = databaseAt87WithOldData();
    migrateBrewBotDatabase(db);
    const id = insertItem(db);
    db.prepare(
      "INSERT INTO slpc_work_item_activity (work_item_id, actor, event, detail, created_at) VALUES (?, 'agent-a', 'updated', 'created', ?)",
    ).run(id, NOW);

    db.prepare("DELETE FROM slpc_work_items WHERE id = ?").run(id);

    expect(db.prepare("SELECT COUNT(*) AS n FROM slpc_work_item_activity").get()).toEqual({ n: 0 });
  });

  it("R-SB-02 keeps an intervention and an intake when their work item is deleted, with the link NULL", () => {
    const db = databaseAt87WithOldData();
    migrateBrewBotDatabase(db);
    const id = insertItem(db);
    db.prepare(
      "INSERT INTO slpc_interventions (work_item_id, type, source, description, impact, created_at) VALUES (?, 'correction', 'human', 'Fix scope', '', ?)",
    ).run(id, NOW);
    db.prepare(
      "INSERT INTO slpc_intakes (work_type, summary, lane, work_item_id, created_at) VALUES ('Task', 'Demo request', 'tiny', ?, ?)",
    ).run(id, NOW);

    db.prepare("DELETE FROM slpc_work_items WHERE id = ?").run(id);

    expect(db.prepare("SELECT work_item_id FROM slpc_interventions").get()).toEqual({ work_item_id: null });
    expect(db.prepare("SELECT work_item_id FROM slpc_intakes").get()).toEqual({ work_item_id: null });
  });

  it("R-SB-02 accepts an intervention with no work item", () => {
    const db = databaseAt87WithOldData();
    migrateBrewBotDatabase(db);

    db.prepare(
      "INSERT INTO slpc_interventions (work_item_id, type, source, description, created_at) VALUES (NULL, 'escalation', 'ci', 'Build broke', ?)",
    ).run(NOW);

    expect(db.prepare("SELECT COUNT(*) AS n FROM slpc_interventions WHERE work_item_id IS NULL").get()).toEqual({
      n: 1,
    });
  });

  it("R-SB-02 rejects an activity event, an intervention type or source, and an intake lane outside their lists", () => {
    const db = databaseAt87WithOldData();
    migrateBrewBotDatabase(db);
    const id = insertItem(db);

    expect(() =>
      db
        .prepare(
          "INSERT INTO slpc_work_item_activity (work_item_id, actor, event, detail, created_at) VALUES (?, 'a', 'deleted', '', ?)",
        )
        .run(id, NOW),
    ).toThrow();
    expect(() =>
      db
        .prepare(
          "INSERT INTO slpc_interventions (type, source, description, created_at) VALUES ('praise', 'human', 'x', ?)",
        )
        .run(NOW),
    ).toThrow();
    expect(() =>
      db
        .prepare(
          "INSERT INTO slpc_interventions (type, source, description, created_at) VALUES ('correction', 'robot', 'x', ?)",
        )
        .run(NOW),
    ).toThrow();
    expect(() =>
      db
        .prepare("INSERT INTO slpc_intakes (work_type, summary, lane, created_at) VALUES ('Task', 'x', 'huge', ?)")
        .run(NOW),
    ).toThrow();
    expect(() =>
      db
        .prepare("INSERT INTO slpc_intakes (work_type, summary, lane, created_at) VALUES ('Task', 'x', 'high_risk', ?)")
        .run(NOW),
    ).not.toThrow();
  });

  it("R-SB-02 requires a description on an intervention and a summary on an intake", () => {
    const db = databaseAt87WithOldData();
    migrateBrewBotDatabase(db);

    expect(() =>
      db
        .prepare(
          "INSERT INTO slpc_interventions (type, source, description, created_at) VALUES ('override', 'human', '', ?)",
        )
        .run(NOW),
    ).toThrow();
    expect(() =>
      db
        .prepare("INSERT INTO slpc_intakes (work_type, summary, lane, created_at) VALUES ('Task', '', 'normal', ?)")
        .run(NOW),
    ).toThrow();
    expect(() =>
      db.prepare("INSERT INTO slpc_intakes (work_type, lane, created_at) VALUES ('Task', 'normal', ?)").run(NOW),
    ).toThrow();
  });
});
