import { isBoundedString, isIdentifier } from "./ipc-bounded-values";
import { isDynamicRecord, isNumber, isString } from "./runtime-values";

export const PROJECT_MODES = ["simple", "slpc"] as const;
export type ProjectMode = (typeof PROJECT_MODES)[number];

export const PROJECT_THREAD_LIMIT = { min: 1, max: 64, fallback: 4 } as const;

export type ProjectGitState =
  | { kind: "notGit" }
  | { kind: "bare" }
  | {
      kind: "git";
      root: string;
      mainRoot: string | null;
      isRoot: boolean;
      isLinkedWorktree: boolean;
      defaultBranch: string | null;
      hasRemote: boolean;
      hasCommits: boolean;
    };

export interface ProjectFolderChoice {
  token: string;
  path: string;
  suggestedName: string;
  git: ProjectGitState;
}

export interface ProjectModels {
  light: string | null;
  medium: string | null;
  heavy: string | null;
}

export interface ProjectSummary {
  channelId: string;
  name: string;
  rootPath: string;
  folderMissing: boolean;
  mainBranch: string;
  mode: ProjectMode;
  testCommand: string | null;
  doneWhen: string | null;
  threadLimit: number;
  models: ProjectModels;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectUnassignedWork {
  channelId: string;
  name: string;
  taskCount: number;
}

export function isProjectUnassignedWorkList(value: unknown): value is ProjectUnassignedWork[] {
  return (
    Array.isArray(value) &&
    value.every(
      (entry) =>
        isDynamicRecord(entry) && isIdentifier(entry.channelId) && isString(entry.name) && isNumber(entry.taskCount),
    )
  );
}

export interface ProjectInitInput {
  token: string;
}

export interface ProjectCreateInput {
  token: string;
  name: string;
  mainBranch: string;
  mode: ProjectMode;
  memberAgentIds: string[];
  leadAgentId: string;
  useRepoRoot: boolean;
}

export interface ProjectAttachInput {
  token: string;
  channelId: string;
  mainBranch: string;
  mode: ProjectMode;
  useRepoRoot: boolean;
  keepInstructions: boolean;
}

export interface ProjectUpdateInput {
  channelId: string;
  mainBranch?: string;
  mode?: ProjectMode;
  testCommand?: string | null;
  doneWhen?: string | null;
  threadLimit?: number;
  models?: ProjectModels;
}

export interface ProjectArchiveInput {
  channelId: string;
}

export interface ProjectRunCheckInput {
  channelId: string;
}

function isNullableString(value: unknown): value is string | null {
  return value === null || isString(value);
}

export function isProjectGitState(value: unknown): value is ProjectGitState {
  if (!isDynamicRecord(value)) return false;
  if (value.kind === "notGit" || value.kind === "bare") return true;
  return (
    value.kind === "git" &&
    isBoundedString(value.root, 1000) &&
    isNullableString(value.mainRoot) &&
    typeof value.isRoot === "boolean" &&
    typeof value.isLinkedWorktree === "boolean" &&
    isNullableString(value.defaultBranch) &&
    typeof value.hasRemote === "boolean" &&
    typeof value.hasCommits === "boolean"
  );
}

export function isProjectFolderChoice(value: unknown): value is ProjectFolderChoice {
  return (
    isDynamicRecord(value) &&
    isString(value.token) &&
    isString(value.path) &&
    isString(value.suggestedName) &&
    isProjectGitState(value.git)
  );
}

export function isProjectSummary(value: unknown): value is ProjectSummary {
  if (!isDynamicRecord(value) || !isDynamicRecord(value.models)) return false;
  return (
    isIdentifier(value.channelId) &&
    isString(value.name) &&
    isString(value.rootPath) &&
    typeof value.folderMissing === "boolean" &&
    isString(value.mainBranch) &&
    (value.mode === "simple" || value.mode === "slpc") &&
    isNullableString(value.testCommand) &&
    isNullableString(value.doneWhen) &&
    isNumber(value.threadLimit) &&
    isNullableString(value.models.light) &&
    isNullableString(value.models.medium) &&
    isNullableString(value.models.heavy) &&
    isString(value.createdAt) &&
    isString(value.updatedAt)
  );
}

export function isProjectSummaryList(value: unknown): value is ProjectSummary[] {
  return Array.isArray(value) && value.every((project) => isProjectSummary(project));
}
