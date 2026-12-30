import type { DatabaseSync } from "node:sqlite";
import { type DynamicRecord, isDynamicRecord } from "@brewbot/contracts/runtime-values";
import { sourceText } from "@brewbot/i18n/source";
import { databaseRow, databaseRows } from "../database/database-rows";

export interface OpenFactoryRunRow {
  runId: number;
  folder: string;
  ranAt: string;
  report: DynamicRecord;
}

export function openFactoryMissingFolder(): never {
  throw new Error(sourceText("error.openfactory.folderMissing"));
}

export class OpenFactoryStore {
  readonly #db: DatabaseSync;
  readonly #now: () => Date;

  constructor(db: DatabaseSync, now: () => Date = () => new Date()) {
    this.#db = db;
    this.#now = now;
  }

  save(folder: string, report: DynamicRecord): OpenFactoryRunRow {
    if (typeof report !== "object" || report === null || Array.isArray(report))
      throw new Error("Invalid OpenFactory report.");
    const ranAt = this.#now().toISOString();
    const result = this.#db
      .prepare("INSERT INTO openfactory_runs (folder, report_json, ran_at) VALUES (?, ?, ?)")
      .run(folder, JSON.stringify(report), ranAt);
    return {
      runId: Number(result.lastInsertRowid),
      folder,
      ranAt,
      report,
    };
  }

  list(): OpenFactoryRunRow[] {
    return databaseRows(this.#db.prepare("SELECT * FROM openfactory_runs ORDER BY run_id DESC LIMIT 100").all()).map(
      decodeRow,
    );
  }
}

function decodeRow(row: DynamicRecord): OpenFactoryRunRow {
  let report: unknown = {};
  try {
    report = JSON.parse(String(row.report_json));
  } catch {
    report = {};
  }
  return {
    runId: Number(row.run_id),
    folder: String(row.folder),
    ranAt: String(row.ran_at),
    report: isDynamicRecord(report) ? report : {},
  };
}

export function decodeOpenFactoryRow(value: unknown): OpenFactoryRunRow | null {
  const row = databaseRow(value);
  return row ? decodeRow(row) : null;
}
