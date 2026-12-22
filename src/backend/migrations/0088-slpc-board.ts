import type { BrewBotMigration } from "./migration";

// The SLPC board: work items (Epic → Feature/Story → Task/Bug/Testcase), their activity, the
// interventions that people, reviewers, CI or agents record, and the intakes that a request becomes.
// IF NOT EXISTS, because this text is the migration and is also safe to run on a fresh database.
//
// - Type, state, priority, severity and lane lists are checked here and in `slpc-schema.ts`; keep both
//   in step. The state transition table lives in `slpc-rules.ts`, not in SQL.
// - `parent_id` is the Epic/Feature a child belongs to; deleting a parent keeps the children (NULL).
// - Deleting a work item deletes its activity. An intervention or intake outlives its item (NULL).
// - Times are ISO 8601 text.
export const SLPC_BOARD_SCHEMA_SQL = `
  CREATE TABLE IF NOT EXISTS slpc_work_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    type TEXT NOT NULL CHECK(type IN ('Epic', 'Feature', 'User Story', 'Technical Story', 'Task', 'Bug', 'Testcase')),
    title TEXT NOT NULL CHECK(length(title) BETWEEN 1 AND 200),
    description TEXT NOT NULL DEFAULT '' CHECK(length(description) <= 4000),
    acceptance_criteria TEXT NOT NULL DEFAULT '' CHECK(length(acceptance_criteria) <= 4000),
    state TEXT NOT NULL DEFAULT 'New'
      CHECK(state IN ('New', 'Accepted', 'Active', 'Resolved', 'Closed', 'Blocked', 'Removed')),
    priority TEXT NOT NULL DEFAULT 'P2' CHECK(priority IN ('P0', 'P1', 'P2', 'P3')),
    severity TEXT CHECK(severity IS NULL OR (type = 'Bug' AND severity IN ('Low', 'Medium', 'High', 'Critical'))),
    parent_id INTEGER REFERENCES slpc_work_items(id) ON DELETE SET NULL,
    assignee_agent_id TEXT CHECK(assignee_agent_id IS NULL OR length(assignee_agent_id) BETWEEN 1 AND 255),
    assignee_label TEXT CHECK(assignee_label IS NULL OR length(assignee_label) BETWEEN 1 AND 200),
    worktree_path TEXT CHECK(worktree_path IS NULL OR length(worktree_path) <= 1000),
    worktree_branch TEXT CHECK(worktree_branch IS NULL OR length(worktree_branch) <= 255),
    spec_path TEXT CHECK(spec_path IS NULL OR length(spec_path) <= 1000),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS slpc_work_items_state ON slpc_work_items(state);
  CREATE INDEX IF NOT EXISTS slpc_work_items_type ON slpc_work_items(type);
  CREATE INDEX IF NOT EXISTS slpc_work_items_parent ON slpc_work_items(parent_id);
  CREATE INDEX IF NOT EXISTS slpc_work_items_assignee_agent ON slpc_work_items(assignee_agent_id);
  CREATE TABLE IF NOT EXISTS slpc_work_item_activity (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    work_item_id INTEGER NOT NULL REFERENCES slpc_work_items(id) ON DELETE CASCADE,
    actor TEXT NOT NULL CHECK(length(actor) BETWEEN 1 AND 255),
    event TEXT NOT NULL
      CHECK(event IN ('assigned', 'state_changed', 'updated', 'reqs_check', 'review', 'intervention')),
    old_state TEXT CHECK(old_state IS NULL OR old_state IN ('New', 'Accepted', 'Active', 'Resolved', 'Closed', 'Blocked', 'Removed')),
    new_state TEXT CHECK(new_state IS NULL OR new_state IN ('New', 'Accepted', 'Active', 'Resolved', 'Closed', 'Blocked', 'Removed')),
    detail TEXT NOT NULL DEFAULT '' CHECK(length(detail) <= 4000),
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS slpc_work_item_activity_item ON slpc_work_item_activity(work_item_id, id);
  CREATE TABLE IF NOT EXISTS slpc_interventions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    work_item_id INTEGER REFERENCES slpc_work_items(id) ON DELETE SET NULL,
    type TEXT NOT NULL CHECK(type IN ('correction', 'override', 'escalation', 'approval')),
    source TEXT NOT NULL CHECK(source IN ('human', 'reviewer', 'ci', 'agent')),
    description TEXT NOT NULL CHECK(length(description) BETWEEN 1 AND 4000),
    impact TEXT NOT NULL DEFAULT '' CHECK(length(impact) <= 4000),
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS slpc_interventions_item ON slpc_interventions(work_item_id);
  CREATE TABLE IF NOT EXISTS slpc_intakes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    work_type TEXT NOT NULL CHECK(work_type IN ('Epic', 'Feature', 'User Story', 'Technical Story', 'Task', 'Bug', 'Testcase')),
    summary TEXT NOT NULL CHECK(length(summary) BETWEEN 1 AND 4000),
    lane TEXT NOT NULL CHECK(lane IN ('tiny', 'normal', 'high_risk')),
    work_item_id INTEGER REFERENCES slpc_work_items(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS slpc_intakes_item ON slpc_intakes(work_item_id);
`;

export const migration: BrewBotMigration = {
  version: 88,
  name: "slpc-board",
  up: (db) => db.exec(SLPC_BOARD_SCHEMA_SQL),
};
