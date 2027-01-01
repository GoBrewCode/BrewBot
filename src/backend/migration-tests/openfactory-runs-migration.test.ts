// @vitest-environment node
import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it } from "vitest";
import { LATEST_SCHEMA_VERSION, migrateBrewBotDatabase } from "../brewbot-database-schema";
import { LATER_EMPTY_PROJECT_TABLES } from "./migration-harness";

const databases: DatabaseSync[] = [];
afterEach(() => {
  for (const db of databases.splice(0)) db.close();
});

const NOW = "2026-12-30T10:00:00.000Z";
const REPORT = JSON.stringify({ rows: [], met: 0, meets: false, tool: "1.30.0" });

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

function seed(db: DatabaseSync): void {
  db.prepare(
    `INSERT INTO projection_agent_memories
    (memory_id, agent_id, text, normalized_text, origin, source_turn_id, created_at, updated_at, last_event_sequence)
    VALUES ('memory-1', 'chief', 'Keep this row', 'keep this row', 'manual', NULL, ?, ?, 1)`,
  ).run(NOW, NOW);
}

function insertRun(db: DatabaseSync, folder: string): void {
  db.prepare("INSERT INTO openfactory_runs (folder, report_json, ran_at) VALUES (?, ?, ?)").run(folder, REPORT, NOW);
}

function contents(db: DatabaseSync): Record<string, unknown[]> {
  const tables = db
    .prepare(
      `SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'
       AND name <> 'schema_migrations' AND name NOT LIKE 'agent_memory_search%' AND name NOT LIKE 'thread_message_search%' ORDER BY name`,
    )
    .all()
    .map((row) => String(row.name));
  return Object.fromEntries(tables.map((table) => [table, db.prepare(`SELECT * FROM "${table}"`).all()]));
}

function expectHealthy(db: DatabaseSync): void {
  expect(db.prepare("SELECT MAX(version) AS version FROM schema_migrations").get()).toEqual({
    version: LATEST_SCHEMA_VERSION,
  });
  expect(db.prepare("PRAGMA foreign_keys").get()).toEqual({ foreign_keys: 1 });
  expect(db.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
  expect(db.prepare("PRAGMA integrity_check").get()).toEqual({ integrity_check: "ok" });
}

describe("R-OFB-02 openfactory_runs migration", () => {
  it("creates the table and the index on a new database and on an upgrade from 93", () => {
    const db = databaseAt(93);
    seed(db);
    const before = contents(db);
    migrateBrewBotDatabase(db);
    expect(contents(db)).toEqual({
      ...before,
      openfactory_runs: [],
      projects: [],
      project_runs: [],
      project_commits: [],
      project_task_edges: [],
      project_task_files: [],
      ...LATER_EMPTY_PROJECT_TABLES,
    });
    insertRun(db, "/tmp/demo");
    expect(db.prepare("SELECT run_id, folder, report_json, ran_at FROM openfactory_runs").all()).toEqual([
      { run_id: 1, folder: "/tmp/demo", report_json: REPORT, ran_at: NOW },
    ]);
    expect(db.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE name = 'openfactory_runs_ran_at'").get()).toEqual({
      n: 1,
    });
    expectHealthy(db);
  });

  it("rolls back the table and the marker after a late failure, then retries", () => {
    const db = databaseAt(93);
    seed(db);
    const before = contents(db);
    db.exec(`CREATE TEMP TRIGGER fail_marker BEFORE INSERT ON schema_migrations WHEN new.version=94
      BEGIN SELECT RAISE(ABORT, 'late failure'); END;`);
    expect(() => migrateBrewBotDatabase(db)).toThrow("migration to version 94 failed");
    expect(contents(db)).toEqual(before);
    expect(db.prepare("SELECT version FROM schema_migrations WHERE version=94").all()).toEqual([]);
    db.exec("DROP TRIGGER fail_marker");
    migrateBrewBotDatabase(db);
    expect(contents(db)).toEqual({
      ...before,
      openfactory_runs: [],
      projects: [],
      project_runs: [],
      project_commits: [],
      project_task_edges: [],
      project_task_files: [],
      ...LATER_EMPTY_PROJECT_TABLES,
    });
    expectHealthy(db);
  });

  it("keeps runs of a database that already had version 94 when it runs again", () => {
    const db = databaseAt(93);
    migrateBrewBotDatabase(db);
    insertRun(db, "/tmp/kept");
    const before = contents(db);
    migrateBrewBotDatabase(db);
    expect(contents(db)).toEqual(before);
    expectHealthy(db);
  });
});
