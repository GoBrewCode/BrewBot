import type { BrewBotMigration } from "./migration";

// Remembers which imported workspace item or intervention became which BrewBot row, so a second import
// adds nothing. No foreign key to the work items: removing one must not break the record. The channel
// link cascades, so deleting a project's channel forgets its imports.
export const WORKSPACE_IMPORT_SCHEMA_SQL = `
  CREATE TABLE IF NOT EXISTS workspace_import_sources (
    source_workspace TEXT NOT NULL CHECK(length(source_workspace) BETWEEN 1 AND 1000),
    source_kind TEXT NOT NULL CHECK(source_kind IN ('item', 'intervention')),
    source_id INTEGER NOT NULL,
    channel_id TEXT NOT NULL REFERENCES projection_channels(channel_id) ON DELETE CASCADE,
    work_item_id INTEGER NULL,
    imported_at TEXT NOT NULL,
    PRIMARY KEY(source_workspace, source_kind, source_id)
  );
  CREATE INDEX IF NOT EXISTS workspace_import_sources_work_item ON workspace_import_sources(work_item_id);
`;

export const migration: BrewBotMigration = {
  version: 96,
  name: "workspace-import",
  up: (db) => db.exec(WORKSPACE_IMPORT_SCHEMA_SQL),
};
