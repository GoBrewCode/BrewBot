import { existsSync } from "node:fs";
import type {
  ProjectGitState,
  ProjectReview,
  ProjectReviewCommit,
  ProjectReviewFile,
  ProjectReviewInput,
  ProjectTestState,
} from "@brewbot/contracts/ipc";
import { sourceText } from "@brewbot/i18n/source";
import { Effect, Result } from "effect";
import type { ProjectGit, ProjectGitTask } from "../project-git/project-git";
import { parseReview, type ReviewReport } from "./project-plan";
import type { ProjectRow, ProjectRunRow, ProjectStore } from "./project-store";

const COMMENT_LIMIT = 20;
const KEPT_STATES = new Set(["landed", "failed", "dropped"]);
const CRITERIA_LIMIT = 50;

export interface ProjectReviewGit {
  status(task: ProjectGitTask): Promise<{ headSha: string; dirty: boolean } | null>;
  files(task: ProjectGitTask): Promise<ProjectReviewFile[] | null>;
  commits(task: ProjectGitTask): Promise<ProjectReviewCommit[] | null>;
}

export function projectReviewGit(git: ProjectGit): ProjectReviewGit {
  return {
    status: async (task) => {
      const result = await Effect.runPromise(Effect.result(git.status(task)));
      return Result.isSuccess(result) ? { headSha: result.success.headSha, dirty: result.success.dirty } : null;
    },
    files: async (task) => {
      const result = await Effect.runPromise(Effect.result(git.diff(task)));
      return Result.isSuccess(result)
        ? result.success.map((file) => ({
            path: file.path,
            oldPath: file.oldPath,
            kind: file.kind,
            added: file.added,
            removed: file.removed,
            binary: file.binary,
            tooLarge: file.tooLarge,
            patch: file.patch,
          }))
        : null;
    },
    commits: async (task) => {
      const result = await Effect.runPromise(Effect.result(git.commits(task)));
      return Result.isSuccess(result)
        ? result.success.map((commit) => ({
            sha: commit.sha,
            title: commit.title,
            time: commit.time,
            added: commit.added,
            removed: commit.removed,
            byPerson: commit.byPerson,
          }))
        : null;
    },
  };
}

export interface ProjectReviewDependencies {
  store: ProjectStore;
  git: ProjectReviewGit;
  inspect(folder: string): Promise<ProjectGitState>;
}

interface WorktreeSnapshot {
  headSha: string;
  dirty: boolean;
  headMoved: boolean;
  files: ProjectReviewFile[];
  commits: ProjectReviewCommit[];
}

async function readWorktree(git: ProjectReviewGit, task: ProjectGitTask): Promise<WorktreeSnapshot | null> {
  const before = await git.status(task);
  if (before === null) return null;
  const files = await git.files(task);
  const commits = await git.commits(task);
  const after = await git.status(task);
  if (files === null || commits === null || after === null) return null;
  return {
    headSha: after.headSha,
    dirty: before.dirty || after.dirty,
    headMoved: before.headSha !== after.headSha,
    files,
    commits,
  };
}

function reportOf(run: ProjectRunRow | null): ReviewReport | null {
  if (run?.reviewNote === null || run?.reviewNote === undefined) return null;
  try {
    return parseReview(run.reviewNote);
  } catch {
    return null;
  }
}

function testsOf(run: ProjectRunRow | null): { state: ProjectTestState; log: string | null } {
  if (run === null || run.testStatus === null || run.testStatus === undefined) return { state: "none", log: null };
  if (run.testStatus === "passed") return { state: "passed", log: null };
  if (run.testStatus === "unavailable") return { state: "unavailable", log: run.testLog ?? null };
  return { state: "failed", log: run.testLog ?? null };
}

export function conflictFilesOf(error: string | null): string[] | null {
  const message = sourceText("error.projectGit.conflict");
  if (error === null || !error.startsWith(message)) return null;
  return error
    .slice(message.length)
    .trim()
    .split(", ")
    .filter((file) => file !== "");
}

export async function projectReview(
  deps: ProjectReviewDependencies,
  project: ProjectRow,
  input: ProjectReviewInput,
): Promise<ProjectReview> {
  const { store } = deps;
  const work = store.workItem(project.channelId, input.itemId);
  if (!work) throw new Error(sourceText("error.projects.reviewItemMissing"));
  const run = store.latestRun(project.channelId, String(input.itemId));
  const reviews = store.itemReviews(project.channelId, input.itemId);
  const state = await deps.inspect(project.rootPath);
  const base: ProjectReview = {
    channelId: project.channelId,
    itemId: input.itemId,
    title: work.title,
    agentId: run?.agentId ?? "",
    branch: run?.branch ?? "",
    mainBranch: project.mainBranch,
    headSha: run?.headSha ?? run?.baseSha ?? "",
    hasRemote: state.kind === "git" && state.hasRemote,
    conflictFiles: conflictFilesOf(run?.error ?? null),
    tests: testsOf(run),
    reviewerAgentId: reviews.at(-1)?.actor ?? null,
    comments: [
      ...(run !== null && run.reviewAgentId === run.agentId ? [sourceText("error.projects.reviewBySameBot")] : []),
      ...reviews.slice(-COMMENT_LIMIT).map((entry) => entry.detail),
    ],
    criteria: work.acceptanceCriteria
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line !== "")
      .slice(0, CRITERIA_LIMIT)
      .map((text, index) => {
        const entry = reportOf(run)?.criteria[index];
        return { text, met: entry?.met ?? null, evidence: entry?.evidence ?? null };
      }),
    files: [],
    commits: [],
    tokens: null,
    costUsd: null,
    blocked: null,
    error: run?.error ?? null,
    copyKept: run !== null && KEPT_STATES.has(run.state) && existsSync(run.worktreePath),
  };
  const blocked = (reason: string): ProjectReview => ({ ...base, blocked: reason });
  if (!run) return blocked(sourceText("error.projects.reviewNoRun"));
  if (run.state !== "waiting") return blocked(sourceText("error.projects.approveNotWaiting"));
  const task = { root: project.rootPath, path: run.worktreePath, branch: run.branch, baseSha: run.baseSha };
  let snapshot = await readWorktree(deps.git, task);
  if (snapshot?.headMoved) snapshot = await readWorktree(deps.git, task);
  if (snapshot === null) return blocked(sourceText("error.projects.reviewWorktreeMissing"));
  if (snapshot.headMoved) return blocked(sourceText("error.projects.reviewMoved"));
  if (snapshot.dirty) return blocked(sourceText("error.projects.reviewDirty"));
  if (run.headSha !== null && snapshot.headSha !== run.headSha)
    return blocked(sourceText("error.projects.reviewMoved"));
  return { ...base, headSha: run.headSha ?? snapshot.headSha, files: snapshot.files, commits: snapshot.commits };
}
