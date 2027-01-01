// @vitest-environment node
import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it } from "vitest";
import { LATEST_SCHEMA_VERSION, migrateBrewBotDatabase } from "../brewbot-database-schema";

const databases: DatabaseSync[] = [];
afterEach(() => {
  for (const db of databases.splice(0)) db.close();
});

const NOW = "2027-01-01T10:00:00.000Z";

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

function seedChannel(db: DatabaseSync, channelId: string): void {
  db.prepare("INSERT INTO projection_channels(channel_id, channel_json) VALUES (?, '{}')").run(channelId);
}

function insertProject(db: DatabaseSync, channelId: string, rootPath: string): void {
  db.prepare(
    `INSERT INTO projects (channel_id, root_path, main_branch, mode, created_at, updated_at)
     VALUES (?, ?, 'main', 'simple', ?, ?)`,
  ).run(channelId, rootPath, NOW, NOW);
}

function insertRun(db: DatabaseSync, runId: string, itemId: string, state: string): void {
  db.prepare(
    `INSERT INTO project_runs (run_id, channel_id, item_id, agent_id, round, difficulty, worktree_path, branch,
       base_sha, state, started_at)
     VALUES (?, 'ops', ?, 'chief', 1, 'light', '/work/t', 'task/1-a', 'abcd1234', ?, ?)`,
  ).run(runId, itemId, state, NOW);
}

function expectHealthy(db: DatabaseSync): void {
  expect(db.prepare("SELECT MAX(version) AS version FROM schema_migrations").get()).toEqual({
    version: LATEST_SCHEMA_VERSION,
  });
  expect(db.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
  expect(db.prepare("PRAGMA integrity_check").get()).toEqual({ integrity_check: "ok" });
}

function projectTables(db: DatabaseSync): string[] {
  return db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
    .all()
    .map((row) => String(row.name))
    .filter((name) => name === "projects" || name.startsWith("project_"));
}

const PROJECT_TABLES = [
  "project_commits",
  "project_plan_failures",
  "project_plan_threads",
  "project_runs",
  "project_task_edges",
  "project_task_files",
  "project_task_holds",
  "project_task_plan",
  "projects",
];

describe("R-FH-71 projects migration", () => {
  it("adds the project tables on an upgrade from 94 and keeps the channel rows", () => {
    const db = databaseAt(94);
    seedChannel(db, "ops");
    migrateBrewBotDatabase(db);
    expect(db.prepare("SELECT channel_id FROM projection_channels").all()).toEqual([{ channel_id: "ops" }]);
    expect(db.prepare("SELECT COUNT(*) AS n FROM projects").get()).toEqual({ n: 0 });
    expectHealthy(db);
  });

  it("keeps the rows of a database that already has version 95 when it runs again", () => {
    const db = databaseAt(94);
    seedChannel(db, "ops");
    migrateBrewBotDatabase(db);
    insertProject(db, "ops", "/Users/me/app");
    migrateBrewBotDatabase(db);
    expect(db.prepare("SELECT root_path, thread_limit FROM projects").all()).toEqual([
      { root_path: "/Users/me/app", thread_limit: 4 },
    ]);
    expectHealthy(db);
  });

  it("rejects a second project for the same folder and a second open run for the same item", () => {
    const db = databaseAt(94);
    seedChannel(db, "ops");
    seedChannel(db, "other");
    migrateBrewBotDatabase(db);
    insertProject(db, "ops", "/Users/me/app");
    expect(() => insertProject(db, "other", "/Users/me/app")).toThrow();
    insertRun(db, "run-1", "item-1", "running");
    expect(() => insertRun(db, "run-2", "item-1", "review")).toThrow();
    insertRun(db, "run-3", "item-1", "landed");
    expect(db.prepare("SELECT COUNT(*) AS n FROM project_runs").get()).toEqual({ n: 2 });
  });

  it("removes a project and its runs when its channel is deleted", () => {
    const db = databaseAt(94);
    seedChannel(db, "ops");
    migrateBrewBotDatabase(db);
    insertProject(db, "ops", "/Users/me/app");
    insertRun(db, "run-1", "item-1", "landed");
    db.prepare("DELETE FROM projection_channels WHERE channel_id = 'ops'").run();
    expect(db.prepare("SELECT COUNT(*) AS n FROM projects").get()).toEqual({ n: 0 });
    expect(db.prepare("SELECT COUNT(*) AS n FROM project_runs").get()).toEqual({ n: 0 });
    expectHealthy(db);
  });

  it("creates the nine project tables", () => {
    const db = databaseAt(94);
    migrateBrewBotDatabase(db);
    expect(projectTables(db)).toEqual(PROJECT_TABLES);
    expectHealthy(db);
  });

  it("leaves no project table and keeps version 94 when the migration fails", () => {
    const db = databaseAt(94);
    seedChannel(db, "ops");
    db.exec(`CREATE TEMP TRIGGER stop_at_95 BEFORE INSERT ON schema_migrations WHEN new.version = 95
      BEGIN SELECT RAISE(ABORT, 'fixture stop'); END;`);
    expect(() => migrateBrewBotDatabase(db)).toThrow("migration to version 95 failed");
    expect(projectTables(db)).toEqual([]);
    expect(db.prepare("SELECT MAX(version) AS version FROM schema_migrations").get()).toEqual({ version: 94 });
    expect(db.prepare("SELECT channel_id FROM projection_channels").all()).toEqual([{ channel_id: "ops" }]);
    expect(db.prepare("PRAGMA integrity_check").get()).toEqual({ integrity_check: "ok" });
  });
});
