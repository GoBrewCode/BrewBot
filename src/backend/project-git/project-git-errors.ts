import type { SourceMessages } from "@brewbot/i18n/source";
import { sourceText } from "@brewbot/i18n/source";
import { Schema } from "effect";

export const PROJECT_GIT_CODES = [
  "notGit",
  "noFolder",
  "branchMissing",
  "worktreeFailed",
  "dirty",
  "staleApproval",
  "conflict",
  "testFailed",
  "pushDenied",
  "network",
  "protectedBranch",
  "timeout",
  "failed",
  "mainCheckedOut",
  "invalidName",
  "unmerged",
  "nothingToLand",
  "remoteAmbiguous",
  "rootDirty",
  "headMoved",
  "worktreeLink",
  "mergeInProgress",
  "conflictMarkers",
  "gitTooOld",
  "testUnconfined",
] as const;

export type ProjectGitCode = (typeof PROJECT_GIT_CODES)[number];

const ERROR_KEYS = {
  notGit: "error.projectGit.notGit",
  noFolder: "error.projectGit.noFolder",
  branchMissing: "error.projectGit.branchMissing",
  worktreeFailed: "error.projectGit.worktreeFailed",
  dirty: "error.projectGit.dirty",
  staleApproval: "error.projectGit.staleApproval",
  conflict: "error.projectGit.conflict",
  testFailed: "error.projectGit.testFailed",
  pushDenied: "error.projectGit.pushDenied",
  network: "error.projectGit.network",
  protectedBranch: "error.projectGit.protectedBranch",
  timeout: "error.projectGit.timeout",
  failed: "error.projectGit.failed",
  mainCheckedOut: "error.projectGit.mainCheckedOut",
  invalidName: "error.projectGit.invalidName",
  unmerged: "error.projectGit.unmerged",
  nothingToLand: "error.projectGit.nothingToLand",
  remoteAmbiguous: "error.projectGit.remoteAmbiguous",
  rootDirty: "error.projectGit.rootDirty",
  headMoved: "error.projectGit.headMoved",
  worktreeLink: "error.projectGit.worktreeLink",
  mergeInProgress: "error.projectGit.mergeInProgress",
  conflictMarkers: "error.projectGit.conflictMarkers",
  gitTooOld: "error.projectGit.gitTooOld",
  testUnconfined: "error.projectGit.testUnconfined",
} as const satisfies Record<ProjectGitCode, keyof SourceMessages>;

export class ProjectGitError extends Schema.TaggedError<ProjectGitError>()("ProjectGitError", {
  code: Schema.Literals(PROJECT_GIT_CODES),
  message: Schema.String,
  files: Schema.Array(Schema.String),
  log: Schema.String,
}) {}

export function redact(text: string): string {
  return text.replace(/([a-z][a-z0-9+.-]*:\/\/)[^\s/@]+@/gi, "$1***@").slice(-4000);
}

export function projectGitError(code: ProjectGitCode, files: readonly string[] = [], log = ""): ProjectGitError {
  return new ProjectGitError({ code, message: sourceText(ERROR_KEYS[code]), files: [...files], log: redact(log) });
}
