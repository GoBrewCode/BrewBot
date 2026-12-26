// @vitest-environment node
import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it } from "vitest";
import { LATEST_SCHEMA_VERSION, migrateBrewBotDatabase } from "../brewbot-database-schema";

const databases: DatabaseSync[] = [];
afterEach(() => {
  for (const db of databases.splice(0)) db.close();
});

const NOW = "2026-12-23T10:00:00.000Z";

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

function channel(db: DatabaseSync, channelId: string, agentIds: readonly string[]): void {
  const members = agentIds.map((agentId) => ({ agentId }));
  db.prepare("INSERT INTO projection_channels (channel_id, channel_json) VALUES (?, ?)").run(
    channelId,
    JSON.stringify({ channelId, members }),
  );
}

function insertItem(db: DatabaseSync, title: string): number {
  const result = db
    .prepare("INSERT INTO slpc_work_items (type, title, created_at, updated_at) VALUES ('Task', ?, ?, ?)")
    .run(title, NOW, NOW);
  return Number(result.lastInsertRowid);
}

function role(db: DatabaseSync, channelId: string, agentId: string, value: string): void {
  db.prepare("INSERT INTO slpc_channel_roles (channel_id, agent_id, role) VALUES (?, ?, ?)").run(
    channelId,
    agentId,
    value,
  );
}

describe("R-SW-11 slpc_work_items channel columns", () => {
  it("R-SW-11 keeps the items that existed before migration 90 and leaves their new columns empty", () => {
    const db = databaseAt(88);
    channel(db, "group-demo", ["bot-lead"]);
    const id = insertItem(db, "Old task");
    migrateBrewBotDatabase(db);

    expect(LATEST_SCHEMA_VERSION).toBe(93);
    expect(
      db
        .prepare(
          "SELECT title, channel_id, root_task_id, approved_at, approved_by, goal, task_outcome, qc_task_id FROM slpc_work_items WHERE id = ?",
        )
        .get(id),
    ).toEqual({
      title: "Old task",
      channel_id: null,
      root_task_id: null,
      approved_at: null,
      approved_by: null,
      goal: 0,
      task_outcome: null,
      qc_task_id: null,
    });
  });

  it("R-SW-11 stores an item in a group and keeps the group on it", () => {
    const db = databaseAt(88);
    channel(db, "group-demo", ["bot-lead"]);
    migrateBrewBotDatabase(db);
    db.prepare(
      "INSERT INTO slpc_work_items (type, title, channel_id, goal, created_at, updated_at) VALUES ('Feature', 'Goal', 'group-demo', 1, ?, ?)",
    ).run(NOW, NOW);

    expect(db.prepare("SELECT channel_id, goal FROM slpc_work_items WHERE title = 'Goal'").get()).toEqual({
      channel_id: "group-demo",
      goal: 1,
    });
  });

  it("R-SW-11 refuses a goal value other than 0 or 1 and an unknown task outcome", () => {
    const db = databaseAt(88);
    migrateBrewBotDatabase(db);
    expect(() =>
      db
        .prepare(
          "INSERT INTO slpc_work_items (type, title, goal, created_at, updated_at) VALUES ('Task', 'x', 2, ?, ?)",
        )
        .run(NOW, NOW),
    ).toThrow();
    expect(() =>
      db
        .prepare(
          "INSERT INTO slpc_work_items (type, title, task_outcome, created_at, updated_at) VALUES ('Task', 'x', 'done', ?, ?)",
        )
        .run(NOW, NOW),
    ).toThrow();
  });

  it("R-SW-11 sets the group of an item to NULL when the group is deleted", () => {
    const db = databaseAt(88);
    db.exec("PRAGMA foreign_keys = ON");
    channel(db, "group-demo", ["bot-lead"]);
    migrateBrewBotDatabase(db);
    db.prepare(
      "INSERT INTO slpc_work_items (type, title, channel_id, created_at, updated_at) VALUES ('Task', 'Grouped', 'group-demo', ?, ?)",
    ).run(NOW, NOW);

    db.prepare("DELETE FROM projection_channels WHERE channel_id = ?").run("group-demo");

    expect(db.prepare("SELECT title, channel_id FROM slpc_work_items WHERE title = 'Grouped'").get()).toEqual({
      title: "Grouped",
      channel_id: null,
    });
  });

  it("R-SW-11 rejects a group id that does not exist", () => {
    const db = databaseAt(88);
    db.exec("PRAGMA foreign_keys = ON");
    migrateBrewBotDatabase(db);
    expect(() =>
      db
        .prepare(
          "INSERT INTO slpc_work_items (type, title, channel_id, created_at, updated_at) VALUES ('Task', 'x', 'no-such-group', ?, ?)",
        )
        .run(NOW, NOW),
    ).toThrow();
  });
});

describe("R-SW-09 slpc_channel_roles", () => {
  it("R-SW-09 keeps one lead in each group, and a lead in another group is allowed", () => {
    const db = databaseAt(88);
    db.exec("PRAGMA foreign_keys = ON");
    channel(db, "group-a", ["bot-1", "bot-2"]);
    channel(db, "group-b", ["bot-1"]);
    migrateBrewBotDatabase(db);
    role(db, "group-a", "bot-1", "lead");
    role(db, "group-b", "bot-1", "lead");

    expect(() => role(db, "group-a", "bot-2", "lead")).toThrow();
    expect(() => role(db, "group-a", "bot-2", "boss")).toThrow();
    role(db, "group-a", "bot-2", "peer");
    expect(db.prepare("SELECT COUNT(*) AS n FROM slpc_channel_roles WHERE channel_id = 'group-a'").get()).toEqual({
      n: 2,
    });
  });

  it("R-ORG-01 keeps the saved roles and their order, and then allows a chief of staff", () => {
    const db = databaseAt(92);
    db.exec("PRAGMA foreign_keys = ON");
    channel(db, "group-a", ["bot-3", "bot-1", "bot-2"]);
    role(db, "group-a", "bot-3", "supervisor");
    role(db, "group-a", "bot-1", "lead");
    expect(() => role(db, "group-a", "bot-2", "chief")).toThrow();
    migrateBrewBotDatabase(db);
    role(db, "group-a", "bot-2", "chief");

    expect(db.prepare("SELECT agent_id, role FROM slpc_channel_roles ORDER BY rowid").all()).toEqual([
      { agent_id: "bot-3", role: "supervisor" },
      { agent_id: "bot-1", role: "lead" },
      { agent_id: "bot-2", role: "chief" },
    ]);
  });

  it("R-SW-09 removes the roles of a group when the group is deleted", () => {
    const db = databaseAt(88);
    db.exec("PRAGMA foreign_keys = ON");
    channel(db, "group-a", ["bot-1", "bot-2"]);
    migrateBrewBotDatabase(db);
    role(db, "group-a", "bot-1", "lead");
    role(db, "group-a", "bot-2", "qc");

    db.prepare("DELETE FROM projection_channels WHERE channel_id = ?").run("group-a");

    expect(db.prepare("SELECT COUNT(*) AS n FROM slpc_channel_roles").get()).toEqual({ n: 0 });
  });

  it("R-SW-09 refuses a role row for a group that does not exist", () => {
    const db = databaseAt(88);
    db.exec("PRAGMA foreign_keys = ON");
    migrateBrewBotDatabase(db);
    expect(() => role(db, "no-such-group", "bot-1", "peer")).toThrow();
  });
});
