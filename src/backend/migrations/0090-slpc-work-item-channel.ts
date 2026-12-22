import type { BrewBotMigration } from "./migration";

export const SLPC_WORK_ITEM_CHANNEL_SCHEMA_SQL = `
  ALTER TABLE slpc_work_items ADD COLUMN channel_id TEXT REFERENCES projection_channels(channel_id) ON DELETE SET NULL;
  ALTER TABLE slpc_work_items ADD COLUMN root_task_id TEXT CHECK(root_task_id IS NULL OR length(root_task_id) <= 255);
  ALTER TABLE slpc_work_items ADD COLUMN approved_at TEXT;
  ALTER TABLE slpc_work_items ADD COLUMN approved_by TEXT CHECK(approved_by IS NULL OR length(approved_by) BETWEEN 1 AND 255);
  ALTER TABLE slpc_work_items ADD COLUMN goal INTEGER NOT NULL DEFAULT 0 CHECK(goal IN (0, 1));
  ALTER TABLE slpc_work_items ADD COLUMN task_outcome TEXT CHECK(task_outcome IS NULL OR task_outcome IN ('completed', 'failed', 'cancelled'));
  ALTER TABLE slpc_work_items ADD COLUMN qc_task_id TEXT CHECK(qc_task_id IS NULL OR length(qc_task_id) <= 255);
  CREATE INDEX IF NOT EXISTS slpc_work_items_channel ON slpc_work_items(channel_id);
`;

export const migration: BrewBotMigration = {
  version: 90,
  name: "slpc-work-item-channel",
  up: (db) => db.exec(SLPC_WORK_ITEM_CHANNEL_SCHEMA_SQL),
};
