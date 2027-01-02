import { isBoundedString } from "./ipc-bounded-values";
import { isBoolean, isDynamicRecord, isNumber, isString } from "./runtime-values";

export const WORKSPACE_IMPORT_FILE_LIMIT = 5_000;

export const PROJECT_DOCUMENT_SECTIONS = ["docs", "plans", "map"] as const;
export type ProjectDocumentSection = (typeof PROJECT_DOCUMENT_SECTIONS)[number];

export const WORKSPACE_IMPORT_REASONS = [
  "text-too-long",
  "empty",
  "not-a-type",
  "not-a-source",
  "state-unknown",
  "priority-unknown",
  "severity-invalid",
  "severity-not-bug",
  "time-missing",
  "path-too-long",
  "parent-not-in-import",
  "parent-not-imported",
  "work-item-not-imported",
  "no-work-item",
  "excluded-name",
  "outside-workspace",
  "not-a-file",
  "missing",
  "over-1-mb",
  "too-large",
  "unreadable",
  "no-temp-folder",
] as const;
export type WorkspaceImportReason = (typeof WORKSPACE_IMPORT_REASONS)[number];

export interface WorkspaceImportProject {
  name: string;
  items: number;
  documents: number;
}

export interface WorkspaceImportAdjustment {
  kind: "item" | "intervention";
  sourceId: number;
  field: string;
  reason: WorkspaceImportReason;
}

export interface WorkspaceImportPreview {
  token: string;
  projects: WorkspaceImportProject[];
  unassignedItems: number;
  interventions: number;
  harness: {
    status: "read" | "missing" | "refused" | "broken";
    reason: WorkspaceImportReason | null;
    missingTables: string[];
    missingColumns: { table: string; columns: string[] }[];
  };
  adjustments: WorkspaceImportAdjustment[];
  largeFiles: number;
  truncated: boolean;
}

export interface WorkspaceImportCount {
  added: number;
  existing: number;
}

export interface WorkspaceImportSkip {
  kind: "item" | "intervention" | "file";
  ref: string;
  reason: WorkspaceImportReason;
}

export interface WorkspaceImportReport {
  items: WorkspaceImportCount;
  interventions: WorkspaceImportCount;
  documents: WorkspaceImportCount;
  adjusted: WorkspaceImportAdjustment[];
  conflicts: string[];
  skipped: WorkspaceImportSkip[];
}

export interface WorkspaceImportRunInput {
  token: string;
  channelId: string;
  projectNames: string[];
  includeUnassigned: boolean;
}

export interface ProjectDocument {
  path: string;
  size: number;
}

export interface ProjectDocumentListInput {
  channelId: string;
}

export interface ProjectDocumentAddInput {
  channelId: string;
  section: ProjectDocumentSection;
}

export interface ProjectDocumentInput {
  channelId: string;
  path: string;
}

function isCount(value: unknown): value is WorkspaceImportCount {
  return isDynamicRecord(value) && isNumber(value.added) && isNumber(value.existing);
}

export function isWorkspaceImportReason(value: unknown): value is WorkspaceImportReason {
  return WORKSPACE_IMPORT_REASONS.some((reason) => reason === value);
}

function isAdjustment(value: unknown): value is WorkspaceImportAdjustment {
  return (
    isDynamicRecord(value) &&
    (value.kind === "item" || value.kind === "intervention") &&
    isNumber(value.sourceId) &&
    isString(value.field) &&
    isWorkspaceImportReason(value.reason)
  );
}

export function isWorkspaceImportPreview(value: unknown): value is WorkspaceImportPreview {
  return (
    isDynamicRecord(value) &&
    isString(value.token) &&
    Array.isArray(value.projects) &&
    value.projects.every(
      (project) =>
        isDynamicRecord(project) && isString(project.name) && isNumber(project.items) && isNumber(project.documents),
    ) &&
    isNumber(value.unassignedItems) &&
    isNumber(value.interventions) &&
    isDynamicRecord(value.harness) &&
    isString(value.harness.status) &&
    Array.isArray(value.adjustments) &&
    value.adjustments.every(isAdjustment) &&
    isNumber(value.largeFiles) &&
    isBoolean(value.truncated)
  );
}

export function isWorkspaceImportReport(value: unknown): value is WorkspaceImportReport {
  return (
    isDynamicRecord(value) &&
    isCount(value.items) &&
    isCount(value.interventions) &&
    isCount(value.documents) &&
    Array.isArray(value.adjusted) &&
    value.adjusted.every(isAdjustment) &&
    Array.isArray(value.conflicts) &&
    value.conflicts.every(isString) &&
    Array.isArray(value.skipped) &&
    value.skipped.every(
      (skip) =>
        isDynamicRecord(skip) && isString(skip.kind) && isString(skip.ref) && isWorkspaceImportReason(skip.reason),
    )
  );
}

export function isProjectDocumentList(value: unknown): value is ProjectDocument[] {
  return (
    Array.isArray(value) &&
    value.every((file) => isDynamicRecord(file) && isBoundedString(file.path, 1000) && isNumber(file.size))
  );
}
