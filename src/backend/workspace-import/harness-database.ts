import { copyFile, mkdtemp, realpath, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync, type SQLOutputValue } from "node:sqlite";
import { SLPC_LIMITS, type WorkspaceImportReason } from "@brewbot/contracts/ipc";
import { Effect, Option } from "effect";
import {
  SLPC_INTERVENTION_SOURCES,
  SLPC_INTERVENTION_TYPES,
  SLPC_PRIORITIES,
  SLPC_SEVERITIES,
  SLPC_STATES,
  SLPC_TYPES,
} from "../slpc-board/slpc-schema";
import { isMissingFileError } from "../storage/file-errors";
import { isPathInside } from "../storage/path-containment";

export const HARNESS_DATABASE_PATH = join("harness", "harness.db");
export const HARNESS_DATABASE_BYTES_LIMIT = 200 * 1024 * 1024;

const WORK_ITEM_COLUMNS = [
  "id",
  "type",
  "title",
  "description",
  "acceptance_criteria",
  "state",
  "priority",
  "severity",
  "parent_id",
  "spec_path",
  "tags",
  "created_at",
  "updated_at",
] as const;

const INTERVENTION_COLUMNS = ["id", "type", "description", "source", "impact", "created_at", "work_item_id"] as const;

const UTC_TIME = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/;
const PROJECT_PATH = /(?:^|[^\w.-])projects\/([^/\s]+)\//g;

type Row = Record<string, SQLOutputValue>;

export interface ImportedItem {
  sourceId: number | null;
  type: string | null;
  title: string | null;
  description: string | null;
  acceptanceCriteria: string | null;
  state: string | null;
  priority: string | null;
  severity: string | null;
  parentId: string | null;
  specPath: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  projectName: string | null;
}

export interface ImportedIntervention {
  sourceId: number | null;
  type: string | null;
  description: string | null;
  source: string | null;
  impact: string | null;
  createdAt: string | null;
  workItemId: string | null;
}

export interface NeedsAdjusting {
  kind: "item" | "intervention";
  sourceId: number | null;
  field: string;
  reason: WorkspaceImportReason;
}

export interface HarnessDatabaseReport {
  status: "read" | "missing" | "refused" | "broken";
  reason: WorkspaceImportReason | null;
  missingTables: string[];
  missingColumns: { table: string; columns: string[] }[];
  items: ImportedItem[];
  interventions: ImportedIntervention[];
  needsAdjusting: NeedsAdjusting[];
}

const emptyReport = (
  status: HarnessDatabaseReport["status"],
  reason: WorkspaceImportReason | null,
): HarnessDatabaseReport => ({
  status,
  reason,
  missingTables: [],
  missingColumns: [],
  items: [],
  interventions: [],
  needsAdjusting: [],
});

const optional = <A>(run: () => Promise<A>) =>
  Effect.tryPromise({ try: run, catch: (cause) => cause }).pipe(Effect.option, Effect.map(Option.getOrUndefined));

const text = (value: unknown): string | null =>
  value === null || value === undefined ? null : typeof value === "string" ? value : String(value);

const oneOf = (value: string | null, list: readonly string[]) => value !== null && list.includes(value);

const length = (value: string) => Array.from(value).length;

const fits = (value: string | null, max: number) => value === null || length(value) <= max;

const utcToIso = (value: string | null): string | null => {
  if (value === null || !UTC_TIME.test(value)) return null;
  const date = new Date(`${value.replace(" ", "T")}Z`);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
};

const parseTags = (raw: string): string[] => {
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed.filter((tag): tag is string => typeof tag === "string");
  } catch {
    return raw.split(/[,;\s]+/);
  }
  return raw.split(/[,;\s]+/);
};

const projectsIn = (names: ReadonlySet<string>, text: string | null) =>
  new Set([...(text ?? "").matchAll(PROJECT_PATH)].map((match) => match[1] ?? "").filter((name) => names.has(name)));

const assignProject = (fields: readonly Set<string>[]) => {
  for (const found of fields) {
    if (found.size === 1) return [...found][0] ?? null;
    if (found.size > 1) return null;
  }
  return null;
};

const projectFor = (names: ReadonlySet<string>, row: Row) => {
  const tags = new Set(parseTags(text(row.tags) ?? "").filter((tag) => names.has(tag)));
  return assignProject([projectsIn(names, text(row.spec_path)), projectsIn(names, text(row.description)), tags]);
};

type Check = readonly [field: string, ok: boolean, reason: WorkspaceImportReason];

const problemsOf = (checks: readonly Check[], has: (column: string) => boolean) =>
  checks.filter(([field, ok]) => !ok && has(field)).map(([field, , reason]) => ({ field, reason }));

const itemChecks = (row: Row): Check[] => {
  const type = text(row.type);
  const title = text(row.title);
  const description = text(row.description);
  const severity = text(row.severity);
  return [
    ["type", oneOf(type, SLPC_TYPES), "not-a-type"],
    ["title", title !== null && title.trim() !== "", "empty"],
    ["title", fits(title, SLPC_LIMITS.title), "text-too-long"],
    ["description", fits(description, SLPC_LIMITS.text), "text-too-long"],
    ["acceptance_criteria", fits(text(row.acceptance_criteria), SLPC_LIMITS.text), "text-too-long"],
    ["state", oneOf(text(row.state), SLPC_STATES), "state-unknown"],
    ["priority", oneOf(text(row.priority), SLPC_PRIORITIES), "priority-unknown"],
    [
      "severity",
      severity === null || severity === "" || (type === "Bug" && oneOf(severity, SLPC_SEVERITIES)),
      type === "Bug" ? "severity-invalid" : "severity-not-bug",
    ],
    ["spec_path", fits(text(row.spec_path), SLPC_LIMITS.path), "path-too-long"],
    ["created_at", utcToIso(text(row.created_at)) !== null, "time-missing"],
    ["updated_at", utcToIso(text(row.updated_at)) !== null, "time-missing"],
  ];
};

const interventionChecks = (row: Row): Check[] => {
  const description = text(row.description);
  return [
    ["type", oneOf(text(row.type), SLPC_INTERVENTION_TYPES), "not-a-type"],
    ["source", oneOf(text(row.source), SLPC_INTERVENTION_SOURCES), "not-a-source"],
    ["description", description !== null && description.trim() !== "", "empty"],
    ["description", fits(description, SLPC_LIMITS.text), "text-too-long"],
    ["impact", fits(text(row.impact), SLPC_LIMITS.text), "text-too-long"],
    ["created_at", utcToIso(text(row.created_at)) !== null, "time-missing"],
  ];
};

const readTable = (db: DatabaseSync, table: string, wanted: readonly string[], report: HarnessDatabaseReport) => {
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all();
  if (!tables.some((row) => row.name === table)) {
    report.missingTables.push(table);
    return { rows: [], has: () => false };
  }
  const present = new Set(
    db
      .prepare(`PRAGMA table_info(${table})`)
      .all()
      .map((row) => String(row.name)),
  );
  const columns = wanted.filter((column) => present.has(column));
  const missing = wanted.filter((column) => !present.has(column));
  if (missing.length > 0) report.missingColumns.push({ table, columns: missing });
  const rows =
    columns.length === 0 ? [] : db.prepare(`SELECT ${columns.join(", ")} FROM ${table} ORDER BY rowid`).all();
  return { rows, has: (column: string) => present.has(column) };
};

const readTables = (db: DatabaseSync, names: ReadonlySet<string>): HarnessDatabaseReport => {
  const report = emptyReport("read", null);
  const itemTable = readTable(db, "work_item", WORK_ITEM_COLUMNS, report);
  for (const row of itemTable.rows) {
    const sourceId = row.id === undefined || row.id === null ? null : Number(row.id);
    const createdAt = text(row.created_at);
    const updatedAt = text(row.updated_at);
    const item: ImportedItem = {
      sourceId,
      type: text(row.type),
      title: text(row.title),
      description: text(row.description),
      acceptanceCriteria: text(row.acceptance_criteria),
      state: text(row.state),
      priority: text(row.priority),
      severity: text(row.severity),
      parentId: text(row.parent_id),
      specPath: text(row.spec_path),
      createdAt: utcToIso(createdAt) ?? createdAt,
      updatedAt: utcToIso(updatedAt) ?? updatedAt,
      projectName: projectFor(names, row),
    };
    report.items.push(item);
    for (const problem of problemsOf(itemChecks(row), itemTable.has))
      report.needsAdjusting.push({ kind: "item", sourceId, ...problem });
  }
  const interventionTable = readTable(db, "intervention", INTERVENTION_COLUMNS, report);
  for (const row of interventionTable.rows) {
    const sourceId = row.id === undefined || row.id === null ? null : Number(row.id);
    const createdAt = text(row.created_at);
    report.interventions.push({
      sourceId,
      type: text(row.type),
      description: text(row.description),
      source: text(row.source),
      impact: text(row.impact),
      createdAt: utcToIso(createdAt) ?? createdAt,
      workItemId: text(row.work_item_id),
    });
    for (const problem of problemsOf(interventionChecks(row), interventionTable.has))
      report.needsAdjusting.push({ kind: "intervention", sourceId, ...problem });
  }
  return report;
};

const copyIfPresent = async (from: string, to: string) => {
  try {
    await copyFile(from, to);
  } catch (error) {
    if (!isMissingFileError(error)) throw error;
  }
};

const copyAndRead = async (source: string, folder: string, names: ReadonlySet<string>) => {
  const copy = join(folder, "harness.db");
  await copyFile(source, copy);
  await copyIfPresent(`${source}-wal`, `${copy}-wal`);
  const db = new DatabaseSync(copy);
  try {
    return readTables(db, names);
  } finally {
    db.close();
  }
};

export const readHarnessDatabase = Effect.fn("HarnessDatabase.read")(function* (
  root: string,
  names: ReadonlySet<string>,
) {
  const source = yield* optional(() => realpath(join(root, HARNESS_DATABASE_PATH)));
  if (source === undefined) return emptyReport("missing", null);
  if (!isPathInside(root, source)) return emptyReport("refused", "outside-workspace");
  const entry = yield* optional(() => stat(source));
  if (entry === undefined) return emptyReport("missing", null);
  if (!entry.isFile()) return emptyReport("broken", "not-a-file");
  if (entry.size > HARNESS_DATABASE_BYTES_LIMIT) return emptyReport("refused", "too-large");
  const folder = yield* optional(() => mkdtemp(join(tmpdir(), "brewbot-workspace-import-")));
  if (folder === undefined) return emptyReport("broken", "no-temp-folder");
  return yield* Effect.tryPromise({
    try: () => copyAndRead(source, folder, names),
    catch: (cause) => cause,
  }).pipe(
    Effect.catch(() => Effect.succeed(emptyReport("broken", "unreadable"))),
    Effect.ensuring(Effect.promise(() => rm(folder, { recursive: true, force: true }))),
  );
});
