import type { DatabaseSync } from "node:sqlite";
import type { BrewBotMigration } from "./migration";
import { isDynamicRecord } from "./runtime-values";

export const SLPC_WORK_ITEM_CHANNEL_COLUMNS_SQL = [
  ["channel_id", "channel_id TEXT REFERENCES projection_channels(channel_id) ON DELETE SET NULL"],
  ["root_task_id", "root_task_id TEXT CHECK(root_task_id IS NULL OR length(root_task_id) <= 255)"],
  ["approved_at", "approved_at TEXT"],
  ["approved_by", "approved_by TEXT CHECK(approved_by IS NULL OR length(approved_by) BETWEEN 1 AND 255)"],
  ["goal", "goal INTEGER NOT NULL DEFAULT 0 CHECK(goal IN (0, 1))"],
  [
    "task_outcome",
    "task_outcome TEXT CHECK(task_outcome IS NULL OR task_outcome IN ('completed', 'failed', 'cancelled'))",
  ],
  ["qc_task_id", "qc_task_id TEXT CHECK(qc_task_id IS NULL OR length(qc_task_id) <= 255)"],
] as const;

function addSlpcWorkItemColumns(db: DatabaseSync): void {
  const columns = db.prepare("PRAGMA table_info(slpc_work_items)").all();
  for (const [name, definition] of SLPC_WORK_ITEM_CHANNEL_COLUMNS_SQL) {
    if (columns.some((existing) => isDynamicRecord(existing) && existing.name === name)) continue;
    db.exec(`ALTER TABLE slpc_work_items ADD COLUMN ${definition}`);
  }
  db.exec("CREATE INDEX IF NOT EXISTS slpc_work_items_channel ON slpc_work_items(channel_id)");
}

export const migration: BrewBotMigration = {
  version: 90,
  name: "slpc-work-item-channel",
  up: addSlpcWorkItemColumns,
};
