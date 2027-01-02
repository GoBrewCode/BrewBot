import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, renameSync, rmdirSync, rmSync } from "node:fs";
import { mkdir, readFile, realpath, rm, stat, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join } from "node:path";
import type { DatabaseSync } from "node:sqlite";
import {
  SLPC_LIMITS,
  type WorkspaceImportPreview,
  type WorkspaceImportReason,
  type WorkspaceImportReport,
  type WorkspaceImportRunInput,
} from "@brewbot/contracts/ipc";
import { sourceText } from "@brewbot/i18n/source";
import { Effect } from "effect";
import { withTransaction } from "../database/sqlite-transaction";
import { documentFolderName, documentsFolderOf } from "../projects/project-documents";
import {
  SLPC_INTERVENTION_SOURCES,
  SLPC_INTERVENTION_TYPES,
  SLPC_PRIORITIES,
  SLPC_SEVERITIES,
  SLPC_STATES,
  SLPC_TYPES,
  type SlpcState,
} from "../slpc-board/slpc-schema";
import type { SlpcStore } from "../slpc-board/slpc-store";
import { isPathInside } from "../storage/path-containment";
import type { HarnessDatabaseReport } from "./harness-database";
import {
  PROJECTS_PATH,
  readWorkspaceInventory,
  skipped,
  WORKSPACE_IMPORT_LARGE_FILE_BYTES,
  type WorkspaceFile,
  type WorkspaceInventory,
} from "./workspace-import";

export const WORKSPACE_IMPORT_ACTOR = "BrewBot import";
const TOKEN_TTL_MS = 30 * 60 * 1000;
const KEPT_STATES: readonly SlpcState[] = ["New", "Closed", "Removed", "Blocked"];

function oneOf<T extends string>(values: readonly T[], value: string | null | undefined): value is T {
  return values.some((known) => known === value);
}

export interface WorkspaceImportDependencies {
  db: DatabaseSync;
  store: SlpcStore;
  documentsBase: string;
  hasProject(channelId: string): boolean;
  changed(): void;
  now?: () => string;
}

type LedgerKind = "item" | "intervention";
interface LedgerRow {
  channel_id: string;
  work_item_id: number | null;
}

function fail(message: string): never {
  throw new Error(message);
}

function readInventory(root: string): Promise<WorkspaceInventory> {
  return Effect.runPromise(readWorkspaceInventory(root)).catch(() =>
    fail(sourceText("error.projects.importNotWorkspace")),
  );
}

function cut(value: string, limit: number): string {
  return Array.from(value).length > limit ? Array.from(value).slice(0, limit).join("") : value;
}

function utcOrNull(value: string | null): string | null {
  if (value === null) return null;
  const time = new Date(value);
  return Number.isNaN(time.getTime()) ? null : time.toISOString();
}

interface PlannedFile {
  source: string;
  target: string;
  project: string;
  file: WorkspaceFile;
}

interface Plan {
  items: HarnessDatabaseReport["items"];
  interventions: HarnessDatabaseReport["interventions"];
  unlinked: HarnessDatabaseReport["interventions"];
  files: PlannedFile[];
  largeFiles: string[];
}

function inChosenGroups(projectName: string | null, names: ReadonlySet<string>, includeUnassigned: boolean): boolean {
  return projectName === null ? includeUnassigned : names.has(projectName);
}

function planOf(inventory: WorkspaceInventory, names: ReadonlySet<string>, includeUnassigned: boolean): Plan {
  const items = inventory.harness.items.filter((item) => inChosenGroups(item.projectName, names, includeUnassigned));
  const itemIds = new Set(items.map((item) => item.sourceId));
  const interventions = inventory.harness.interventions.filter(
    (intervention) => intervention.workItemId !== null && itemIds.has(Number(intervention.workItemId)),
  );
  const unlinked = includeUnassigned
    ? inventory.harness.interventions.filter((intervention) => intervention.workItemId === null)
    : [];
  const files: PlannedFile[] = [];
  const largeFiles: string[] = [];
  for (const project of inventory.projects) {
    if (!names.has(project.name)) continue;
    const prefix = `${PROJECTS_PATH}/${project.name}/`;
    for (const file of [...project.map, ...project.docs, ...project.plans]) {
      if (!file.path.startsWith(prefix)) continue;
      const inside = file.path.slice(prefix.length);
      if (file.tooLarge) {
        largeFiles.push(file.path);
        continue;
      }
      files.push({
        source: file.path,
        target: `${documentFolderName(project.name)}/${inside}`,
        project: project.name,
        file,
      });
    }
  }
  return { items, interventions, unlinked, files, largeFiles };
}

interface Ledger {
  of(kind: LedgerKind, sourceId: number): LedgerRow | undefined;
  add(kind: LedgerKind, sourceId: number, channelId: string, workItemId: number | null): void;
}

function ledgerFor(db: DatabaseSync, root: string, now: () => string): Ledger {
  return {
    of: (kind, sourceId) => {
      const row = db
        .prepare(
          "SELECT channel_id, work_item_id FROM workspace_import_sources WHERE source_workspace = ? AND source_kind = ? AND source_id = ?",
        )
        .get(root, kind, sourceId);
      if (row === undefined) return undefined;
      const workItemId = row.work_item_id === null ? null : Number(row.work_item_id);
      return { channel_id: String(row.channel_id), work_item_id: workItemId } satisfies LedgerRow;
    },
    add: (kind, sourceId, channelId, workItemId) => {
      db.prepare(
        "INSERT INTO workspace_import_sources (source_workspace, source_kind, source_id, channel_id, work_item_id, imported_at) VALUES (?, ?, ?, ?, ?, ?)",
      ).run(root, kind, sourceId, channelId, workItemId, now());
    },
  };
}

/** Copies the documents that are new into a staging folder. Re-checks each file: the source may have changed since the inventory. */
async function stageDocuments(
  root: string,
  files: readonly PlannedFile[],
  folder: string,
  staging: string,
  report: WorkspaceImportReport,
): Promise<{ staged: { from: string; to: string }[] }> {
  const staged: { from: string; to: string }[] = [];
  for (const planned of files) {
    const ref = planned.source;
    if (ref.split("/").some((part) => skipped(part))) {
      report.skipped.push({ kind: "file", ref, reason: "excluded-name" });
      continue;
    }
    const real = await realpath(join(root, ref)).catch(() => null);
    if (real === null || !isPathInside(root, real)) {
      report.skipped.push({ kind: "file", ref, reason: "outside-workspace" });
      continue;
    }
    const entry = await stat(real).catch(() => null);
    if (entry === null || !entry.isFile()) {
      report.skipped.push({ kind: "file", ref, reason: "not-a-file" });
      continue;
    }
    const data = await readFile(real).catch(() => null);
    if (data === null || data.length > WORKSPACE_IMPORT_LARGE_FILE_BYTES) {
      report.skipped.push({ kind: "file", ref, reason: data === null ? "missing" : "over-1-mb" });
      continue;
    }
    const target = join(folder, planned.target);
    if (existsSync(target)) {
      const current = await readFile(target).catch(() => null);
      if (current?.equals(data)) report.documents.existing += 1;
      else report.conflicts.push(planned.target);
      continue;
    }
    const stagedPath = join(staging, planned.target);
    await mkdir(dirname(stagedPath), { recursive: true });
    await writeFile(stagedPath, data, { flag: "wx" });
    staged.push({ from: stagedPath, to: target });
  }
  return { staged };
}

function removeEmpty(path: string): void {
  try {
    rmdirSync(path);
  } catch {
    return;
  }
}

/** Creates the folders that the move needs, and remembers which ones it made, so a rollback removes them. */
function ensureFolder(path: string, created: string[]): void {
  const missing: string[] = [];
  for (let current = path; !existsSync(current); current = dirname(current)) missing.unshift(current);
  for (const folder of missing) {
    mkdirSync(folder);
    created.push(folder);
  }
}

export function createWorkspaceImport(deps: WorkspaceImportDependencies) {
  const now = deps.now ?? (() => new Date().toISOString());
  const pending = new Map<string, { root: string; expires: number }>();

  function takeRoot(token: string): string {
    const entry = pending.get(token);
    if (!entry || entry.expires < Date.now()) {
      pending.delete(token);
      fail(sourceText("error.projects.tokenExpired"));
    }
    return entry.root;
  }

  return {
    async choose(picked: string): Promise<WorkspaceImportPreview> {
      if (!isAbsolute(picked)) fail(sourceText("error.projects.importNotWorkspace"));
      const inventory = await readInventory(picked);
      const token = randomUUID();
      pending.set(token, { root: inventory.root, expires: Date.now() + TOKEN_TTL_MS });
      const items = inventory.harness.items;
      return {
        token,
        projects: inventory.projects.map((project) => ({
          name: project.name,
          items: items.filter((item) => item.projectName === project.name).length,
          documents: project.map.length + project.docs.length + project.plans.length,
        })),
        unassignedItems: items.filter((item) => item.projectName === null).length,
        interventions: inventory.harness.interventions.length,
        harness: {
          status: inventory.harness.status,
          reason: inventory.harness.reason,
          missingTables: inventory.harness.missingTables,
          missingColumns: inventory.harness.missingColumns,
        },
        adjustments: inventory.harness.needsAdjusting.map((problem) => ({
          kind: problem.kind,
          sourceId: problem.sourceId ?? 0,
          field: problem.field,
          reason: problem.reason,
        })),
        largeFiles: inventory.projects.reduce(
          (total, project) =>
            total + [...project.map, ...project.docs, ...project.plans].filter((file) => file.tooLarge).length,
          0,
        ),
        truncated: inventory.truncated,
      };
    },

    async run(input: WorkspaceImportRunInput): Promise<WorkspaceImportReport> {
      const root = takeRoot(input.token);
      if (!deps.hasProject(input.channelId)) fail(sourceText("error.projects.projectMissing"));
      const names = new Set(input.projectNames);
      if (names.size === 0 && !input.includeUnassigned) fail(sourceText("error.projects.importNothing"));
      const inventory = await readInventory(root);
      const plan = planOf(inventory, names, input.includeUnassigned);
      const report: WorkspaceImportReport = {
        items: { added: 0, existing: 0 },
        interventions: { added: 0, existing: 0 },
        documents: { added: 0, existing: 0 },
        adjusted: [],
        conflicts: [],
        skipped: [
          ...plan.largeFiles.map((ref) => ({ kind: "file" as const, ref, reason: "over-1-mb" as const })),
          ...plan.unlinked.map((intervention) => ({
            kind: "intervention" as const,
            ref: String(intervention.sourceId ?? 0),
            reason: "no-work-item" as const,
          })),
        ],
      };
      const folder = documentsFolderOf(deps.documentsBase, input.channelId);
      const staging = join(deps.documentsBase, `.import-${randomUUID()}`);
      const baseExisted = existsSync(deps.documentsBase);
      try {
        const { staged } = await stageDocuments(root, plan.files, folder, staging, report);
        const created: string[] = [];
        const moved: string[] = [];
        try {
          withTransaction(deps.db, () => {
            writeRows(deps, root, input.channelId, plan, report);
            for (const move of staged) {
              ensureFolder(dirname(move.to), created);
              if (existsSync(move.to)) fail(sourceText("error.projects.importFailed"));
              renameSync(move.from, move.to);
              moved.push(move.to);
            }
          });
        } catch (error) {
          for (const path of moved.reverse()) rmSync(path, { force: true });
          for (const path of created.reverse()) rmdirSync(path);
          throw error;
        }
        report.documents.added = staged.length;
        deps.changed();
        return report;
      } finally {
        await rm(staging, { recursive: true, force: true });
        if (!baseExisted) removeEmpty(deps.documentsBase);
      }
    },
  };

  function writeRows(
    dependencies: WorkspaceImportDependencies,
    root: string,
    channelId: string,
    plan: Plan,
    report: WorkspaceImportReport,
  ): void {
    const ledger = ledgerFor(dependencies.db, root, now);
    const selected = new Map(plan.items.map((item) => [item.sourceId, item] as const));
    const placed = new Map<number, number | null>();

    const parentOf = (sourceId: number, parentId: number | null): number | null => {
      if (parentId === null) return null;
      if (!selected.has(parentId)) {
        const prior = ledger.of("item", parentId);
        if (prior !== undefined && prior.channel_id === channelId && prior.work_item_id !== null)
          return prior.work_item_id;
        report.adjusted.push({ kind: "item", sourceId, field: "parentId", reason: "parent-not-in-import" });
        return null;
      }
      const id = placeItem(parentId);
      if (id === null)
        report.adjusted.push({ kind: "item", sourceId, field: "parentId", reason: "parent-not-imported" });
      return id;
    };

    const placeItem = (sourceId: number): number | null => {
      if (placed.has(sourceId)) return placed.get(sourceId) ?? null;
      placed.set(sourceId, null);
      const item = selected.get(sourceId);
      if (item === undefined) return null;
      const prior = ledger.of("item", sourceId);
      if (prior !== undefined) {
        report.items.existing += 1;
        placed.set(sourceId, prior.work_item_id);
        return prior.work_item_id;
      }
      const skip = (reason: WorkspaceImportReason) => {
        report.skipped.push({ kind: "item", ref: String(sourceId), reason });
        return null;
      };
      if (!oneOf(SLPC_TYPES, item.type)) return skip("not-a-type");
      const title = (item.title ?? "").trim();
      if (title === "") return skip("empty");
      const adjust = (field: string, reason: WorkspaceImportReason) =>
        report.adjusted.push({ kind: "item", sourceId, field, reason });
      const fitTitle = cut(title, SLPC_LIMITS.title);
      if (fitTitle !== title) adjust("title", "text-too-long");
      const description = item.description ?? "";
      const criteria = item.acceptanceCriteria ?? "";
      if (Array.from(description).length > SLPC_LIMITS.text) adjust("description", "text-too-long");
      if (Array.from(criteria).length > SLPC_LIMITS.text) adjust("acceptanceCriteria", "text-too-long");
      const rawState = item.state ?? "";
      const knownState = oneOf(SLPC_STATES, rawState) ? rawState : null;
      const keeps = knownState !== null && KEPT_STATES.includes(knownState);
      const state: SlpcState = keeps ? knownState : "New";
      if (knownState === null) adjust("state", "state-unknown");
      const priority = oneOf(SLPC_PRIORITIES, item.priority) ? item.priority : null;
      if (priority === null) adjust("priority", "priority-unknown");
      const isBug = item.type === "Bug";
      const severity = isBug && oneOf(SLPC_SEVERITIES, item.severity) ? item.severity : null;
      if (severity === null && item.severity !== null && item.severity !== "") {
        adjust("severity", isBug ? "severity-invalid" : "severity-not-bug");
      }
      const sourceSpec = item.specPath?.startsWith(`${PROJECTS_PATH}/`)
        ? item.specPath.slice(PROJECTS_PATH.length + 1)
        : item.specPath;
      const specPath = sourceSpec !== null && Array.from(sourceSpec).length > SLPC_LIMITS.path ? null : sourceSpec;
      if (specPath === null && sourceSpec !== null) adjust("specPath", "path-too-long");
      const createdAt = utcOrNull(item.createdAt);
      if (createdAt === null) adjust("createdAt", "time-missing");
      const updatedAt = utcOrNull(item.updatedAt) ?? createdAt ?? now();
      const detail = keeps
        ? `imported; state ${state}`
        : `imported; was ${rawState || "unknown"}, now ${state} and waits for approval`;
      const parentId = parentOf(sourceId, item.parentId === null ? null : Number(item.parentId));
      const created = deps.store.importItem(
        {
          type: item.type,
          title: fitTitle,
          description: cut(description, SLPC_LIMITS.text),
          acceptanceCriteria: cut(criteria, SLPC_LIMITS.text),
          state,
          priority: priority ?? "P2",
          severity,
          parentId,
          specPath,
          channelId,
          createdAt: createdAt ?? now(),
          updatedAt,
          detail,
        },
        WORKSPACE_IMPORT_ACTOR,
      );
      ledger.add("item", sourceId, channelId, created.id);
      report.items.added += 1;
      placed.set(sourceId, created.id);
      return created.id;
    };

    for (const item of [...plan.items].sort((a, b) => (a.sourceId ?? 0) - (b.sourceId ?? 0))) {
      if (item.sourceId !== null) placeItem(item.sourceId);
    }

    for (const intervention of [...plan.interventions].sort((a, b) => (a.sourceId ?? 0) - (b.sourceId ?? 0))) {
      const sourceId = intervention.sourceId ?? 0;
      if (ledger.of("intervention", sourceId) !== undefined) {
        report.interventions.existing += 1;
        continue;
      }
      const skip = (reason: WorkspaceImportReason) =>
        report.skipped.push({ kind: "intervention", ref: String(sourceId), reason });
      const workItemId = placed.get(Number(intervention.workItemId));
      if (workItemId === null || workItemId === undefined) {
        skip("work-item-not-imported");
        continue;
      }
      const type = intervention.type ?? "";
      const source = intervention.source ?? "";
      if (!oneOf(SLPC_INTERVENTION_TYPES, type)) {
        skip("not-a-type");
        continue;
      }
      if (!oneOf(SLPC_INTERVENTION_SOURCES, source)) {
        skip("not-a-source");
        continue;
      }
      const description = (intervention.description ?? "").trim();
      if (description === "") {
        skip("empty");
        continue;
      }
      const adjust = (field: string) =>
        report.adjusted.push({ kind: "intervention", sourceId, field, reason: "text-too-long" });
      if (Array.from(description).length > SLPC_LIMITS.text) adjust("description");
      const impact = intervention.impact ?? "";
      if (Array.from(impact).length > SLPC_LIMITS.text) adjust("impact");
      const createdAt = utcOrNull(intervention.createdAt) ?? now();
      deps.store.importIntervention(
        {
          workItemId,
          type,
          source,
          description: cut(description, SLPC_LIMITS.text),
          impact: cut(impact, SLPC_LIMITS.text),
          createdAt,
        },
        WORKSPACE_IMPORT_ACTOR,
      );
      ledger.add("intervention", sourceId, channelId, null);
      report.interventions.added += 1;
    }
  }
}

export type WorkspaceImport = ReturnType<typeof createWorkspaceImport>;
