import type { DatabaseSync } from "node:sqlite";
import type { BrewBotMigration } from "./migration";

export const PROJECTS_SCHEMA_SQL = `
  CREATE TABLE IF NOT EXISTS projects (
    channel_id TEXT PRIMARY KEY NOT NULL REFERENCES projection_channels(channel_id) ON DELETE CASCADE,
    root_path TEXT NOT NULL UNIQUE CHECK(length(root_path) BETWEEN 1 AND 1000),
    main_branch TEXT NOT NULL CHECK(length(main_branch) BETWEEN 1 AND 255),
    mode TEXT NOT NULL CHECK(mode IN ('simple', 'slpc')),
    test_command TEXT NULL CHECK(test_command IS NULL OR length(test_command) BETWEEN 1 AND 1000),
    done_when TEXT NULL CHECK(done_when IS NULL OR length(done_when) BETWEEN 1 AND 4000),
    thread_limit INTEGER NOT NULL DEFAULT 4 CHECK(thread_limit BETWEEN 1 AND 64),
    model_light TEXT NULL,
    model_medium TEXT NULL,
    model_heavy TEXT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS project_runs (
    run_id TEXT PRIMARY KEY NOT NULL CHECK(length(run_id) BETWEEN 1 AND 255),
    channel_id TEXT NOT NULL REFERENCES projects(channel_id) ON DELETE CASCADE,
    item_id TEXT NOT NULL CHECK(length(item_id) BETWEEN 1 AND 255),
    agent_id TEXT NOT NULL CHECK(length(agent_id) BETWEEN 1 AND 255),
    thread_task_id TEXT NULL,
    round INTEGER NOT NULL CHECK(round >= 1),
    difficulty TEXT NOT NULL CHECK(difficulty IN ('light', 'medium', 'heavy')),
    worktree_path TEXT NOT NULL CHECK(length(worktree_path) BETWEEN 1 AND 1000),
    branch TEXT NOT NULL CHECK(length(branch) BETWEEN 1 AND 255),
    base_sha TEXT NOT NULL,
    head_sha TEXT NULL,
    state TEXT NOT NULL CHECK(state IN ('opening', 'running', 'review', 'waiting', 'landed', 'failed', 'dropped')),
    error TEXT NULL,
    landed_sha TEXT NULL,
    added INTEGER NOT NULL DEFAULT 0 CHECK(added >= 0),
    removed INTEGER NOT NULL DEFAULT 0 CHECK(removed >= 0),
    started_at TEXT NOT NULL,
    ended_at TEXT NULL,
    test_status TEXT NULL CHECK(test_status IS NULL OR test_status IN ('passed', 'failed', 'timeout', 'unavailable')),
    test_log TEXT NULL CHECK(test_log IS NULL OR length(test_log) <= 4000),
    review_note TEXT NULL CHECK(review_note IS NULL OR length(review_note) <= 20000),
    review_thread_id TEXT NULL,
    review_agent_id TEXT NULL,
    tokens_json TEXT NULL,
    cost_usd REAL NULL CHECK(cost_usd IS NULL OR cost_usd >= 0)
  );
  CREATE UNIQUE INDEX IF NOT EXISTS project_runs_one_open_per_item ON project_runs(item_id)
    WHERE state IN ('opening', 'running', 'review', 'waiting');
  CREATE INDEX IF NOT EXISTS project_runs_channel ON project_runs(channel_id, started_at);
  CREATE TABLE IF NOT EXISTS project_commits (
    sha TEXT NOT NULL CHECK(length(sha) BETWEEN 4 AND 64),
    channel_id TEXT NOT NULL REFERENCES projects(channel_id) ON DELETE CASCADE,
    run_id TEXT NULL REFERENCES project_runs(run_id) ON DELETE SET NULL,
    item_id TEXT NOT NULL CHECK(length(item_id) BETWEEN 1 AND 255),
    agent_id TEXT NOT NULL CHECK(length(agent_id) BETWEEN 1 AND 255),
    subject TEXT NOT NULL CHECK(length(subject) <= 1000),
    added INTEGER NOT NULL DEFAULT 0 CHECK(added >= 0),
    removed INTEGER NOT NULL DEFAULT 0 CHECK(removed >= 0),
    committed_at TEXT NOT NULL,
    PRIMARY KEY(channel_id, sha)
  );
  CREATE INDEX IF NOT EXISTS project_commits_time ON project_commits(channel_id, committed_at);
  CREATE TABLE IF NOT EXISTS project_task_edges (
    channel_id TEXT NOT NULL REFERENCES projects(channel_id) ON DELETE CASCADE,
    item_id TEXT NOT NULL CHECK(length(item_id) BETWEEN 1 AND 255),
    depends_on TEXT NOT NULL CHECK(length(depends_on) BETWEEN 1 AND 255),
    PRIMARY KEY(channel_id, item_id, depends_on)
  );
  CREATE TABLE IF NOT EXISTS project_task_plan (
    channel_id TEXT NOT NULL REFERENCES projects(channel_id) ON DELETE CASCADE,
    item_id TEXT NOT NULL CHECK(length(item_id) BETWEEN 1 AND 255),
    difficulty TEXT NOT NULL CHECK(difficulty IN ('light', 'medium', 'heavy')),
    PRIMARY KEY(channel_id, item_id)
  );
  CREATE TABLE IF NOT EXISTS project_task_holds (
    channel_id TEXT NOT NULL REFERENCES projects(channel_id) ON DELETE CASCADE,
    item_id TEXT NOT NULL CHECK(length(item_id) BETWEEN 1 AND 255),
    reason TEXT NOT NULL CHECK(length(reason) <= 1000),
    position INTEGER NULL CHECK(position IS NULL OR position >= 1),
    PRIMARY KEY(channel_id, item_id)
  );
  CREATE TABLE IF NOT EXISTS project_plan_threads (
    channel_id TEXT NOT NULL REFERENCES projects(channel_id) ON DELETE CASCADE,
    goal_id TEXT NOT NULL CHECK(length(goal_id) BETWEEN 1 AND 255),
    agent_id TEXT NOT NULL CHECK(length(agent_id) BETWEEN 1 AND 255),
    thread_task_id TEXT NOT NULL CHECK(length(thread_task_id) BETWEEN 1 AND 255),
    attempt INTEGER NOT NULL DEFAULT 0 CHECK(attempt >= 0),
    PRIMARY KEY(channel_id, goal_id)
  );
  CREATE TABLE IF NOT EXISTS project_plan_failures (
    channel_id TEXT NOT NULL REFERENCES projects(channel_id) ON DELETE CASCADE,
    goal_id TEXT NOT NULL CHECK(length(goal_id) BETWEEN 1 AND 255),
    reason TEXT NOT NULL CHECK(length(reason) BETWEEN 1 AND 1000),
    PRIMARY KEY(channel_id, goal_id)
  );
  CREATE TABLE IF NOT EXISTS project_task_files (
    channel_id TEXT NOT NULL REFERENCES projects(channel_id) ON DELETE CASCADE,
    item_id TEXT NOT NULL CHECK(length(item_id) BETWEEN 1 AND 255),
    path TEXT NOT NULL CHECK(length(path) BETWEEN 1 AND 1000),
    PRIMARY KEY(channel_id, item_id, path)
  );
`;

const PROJECT_THREAD_COLUMNS = [
  "workspace_path TEXT NULL CHECK(workspace_path IS NULL OR length(workspace_path) BETWEEN 1 AND 1000)",
  "blocked_folders TEXT NULL",
  "model TEXT NULL",
  "effort TEXT NULL",
  "project_channel_id TEXT NULL",
];

function addMissingThreadColumns(db: DatabaseSync): void {
  const present = new Set(
    db
      .prepare("PRAGMA table_info(projection_agent_threads)")
      .all()
      .map((row) => String(row.name)),
  );
  for (const definition of PROJECT_THREAD_COLUMNS) {
    const name = definition.split(" ")[0] ?? "";
    if (!present.has(name)) db.exec(`ALTER TABLE projection_agent_threads ADD COLUMN ${definition}`);
  }
}

export const migration: BrewBotMigration = {
  version: 95,
  name: "projects",
  up: (db) => {
    db.exec(PROJECTS_SCHEMA_SQL);
    addMissingThreadColumns(db);
  },
};
