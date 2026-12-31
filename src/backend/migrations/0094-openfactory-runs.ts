import type { BrewBotMigration } from "./migration";

// OpenFactory audit runs: one row per run of the pinned OpenFactory checker on a folder that the
// user picked in the folder dialog. IF NOT EXISTS, because this text is the migration and is also
// safe to run on a fresh database.
//
// - `folder` keeps the path only so the history list can show it again; the checker reads it read-only.
// - `report` keeps the report JSON as the checker printed it: the backend does not interpret it.
// - Deleting a run deletes only its row. Times are ISO 8601 text.
export const OPENFACTORY_RUNS_SCHEMA_SQL = `
  CREATE TABLE IF NOT EXISTS openfactory_runs (
    run_id INTEGER PRIMARY KEY AUTOINCREMENT,
    folder TEXT NOT NULL CHECK(length(folder) BETWEEN 1 AND 1000),
    report_json TEXT NOT NULL,
    ran_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS openfactory_runs_ran_at ON openfactory_runs(ran_at);
`;

export const migration: BrewBotMigration = {
  version: 94,
  name: "openfactory-runs",
  up: (db) => db.exec(OPENFACTORY_RUNS_SCHEMA_SQL),
};
