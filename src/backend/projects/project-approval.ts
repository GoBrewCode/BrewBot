import type { DatabaseSync } from "node:sqlite";
import type {
  ProjectApproveInput,
  ProjectFileText,
  ProjectSaveFilesInput,
  ProjectSendBackInput,
  SlpcState,
} from "@brewbot/contracts/ipc";
import { sourceText } from "@brewbot/i18n/source";
import { Effect, Result } from "effect";
import type { ProjectGit, ProjectGitTask } from "../project-git/project-git";
import type { ProjectGitError } from "../project-git/project-git-errors";
import { SlpcStore } from "../slpc-board/slpc-store";
import { pathInWorktree, readWorktreeText, writeWorktreeTexts } from "./project-files";
import type { ProjectJournal } from "./project-journal";
import { appendProjectRule, type ProjectRulesStore } from "./project-rules";
import type { ProjectRow, ProjectRunRow, ProjectStore } from "./project-store";

const ACTOR = "BrewBot";
const REASON_LIMIT = 2000;
const REMOVABLE = new Set<string>(["landed", "failed", "dropped"]);

export interface ProjectBotPort {
  resume(run: ProjectRunRow, reason: string): Promise<void>;
  tick(channelId: string): Promise<void>;
}

export interface ProjectApprovalDependencies {
  database: DatabaseSync;
  store: ProjectStore;
  git: ProjectGit;
  bot: ProjectBotPort;
  rules: ProjectRulesStore;
  changed: () => void;
  journal?: ProjectJournal | undefined;
  now?: () => string;
}

function fail(message: string): never {
  throw new Error(message);
}

function describe(error: ProjectGitError): string {
  return error.files.length === 0 ? error.message : `${error.message} ${error.files.join(", ")}`;
}

async function settle<A>(effect: Effect.Effect<A, ProjectGitError>) {
  return Effect.runPromise(Effect.result(effect));
}

async function perform<A>(effect: Effect.Effect<A, ProjectGitError>): Promise<A> {
  const outcome = await settle(effect);
  if (Result.isFailure(outcome)) throw new Error(describe(outcome.failure));
  return outcome.success;
}

export function createProjectApproval(deps: ProjectApprovalDependencies) {
  const now = deps.now ?? (() => new Date().toISOString());
  const board = new SlpcStore(deps.database, now);
  const queues = new Map<string, Promise<unknown>>();

  function exclusive<A>(channelId: string, work: () => Promise<A>): Promise<A> {
    const next = (queues.get(channelId) ?? Promise.resolve()).then(work);
    queues.set(
      channelId,
      next.catch(() => undefined),
    );
    return next;
  }

  function latest(project: ProjectRow, itemId: number): ProjectRunRow {
    const run = deps.store.latestRun(project.channelId, String(itemId));
    if (!run) fail(sourceText("error.projects.reviewNoRun"));
    return run;
  }

  function waiting(project: ProjectRow, itemId: number): ProjectRunRow {
    const run = latest(project, itemId);
    if (run.state !== "waiting") fail(sourceText("error.projects.approveNotWaiting"));
    return run;
  }

  function taskOf(project: ProjectRow, run: ProjectRunRow): ProjectGitTask {
    return { root: project.rootPath, path: run.worktreePath, branch: run.branch, baseSha: run.baseSha };
  }

  function moveItem(itemId: number, to: SlpcState): void {
    const current = board.getItem(itemId)?.item.state;
    if (current === undefined) fail(sourceText("error.projects.reviewItemMissing"));
    if (current === to) return;
    board.transition(itemId, to, ACTOR);
    deps.changed();
  }

  function closeItem(itemId: number): void {
    if (board.getItem(itemId)?.item.state === "Active") moveItem(itemId, "Resolved");
    moveItem(itemId, "Closed");
  }

  async function finish(
    project: ProjectRow,
    run: ProjectRunRow,
    task: ProjectGitTask,
    headSha: string,
    landedSha: string | null,
  ) {
    const done: ProjectRunRow = { ...run, headSha, state: "landed", landedSha, error: null, endedAt: now() };
    deps.store.updateRun(done);
    closeItem(Number(run.itemId));
    const closed = await settle(deps.git.closeTask(task, { root: project.rootPath, mainBranch: project.mainBranch }));
    if (Result.isFailure(closed))
      deps.store.updateRun({
        ...done,
        error: `${sourceText("error.projects.copyKept")} ${describe(closed.failure)}`,
      });
  }

  async function landRun(project: ProjectRow, run: ProjectRunRow, headSha: string): Promise<void> {
    const task = taskOf(project, run);
    const status = await perform(deps.git.status(task));
    if (status.dirty) fail(sourceText("error.projects.reviewDirty"));
    if (status.headSha !== headSha || headSha !== run.headSha) fail(sourceText("error.projects.approveStale"));
    if (status.headSha === run.baseSha) {
      await finish(project, run, task, headSha, null);
      return;
    }
    const outcome = await settle(
      deps.git.land({
        root: project.rootPath,
        mainBranch: project.mainBranch,
        task,
        approvedSha: headSha,
        testCommand: project.testCommand,
        push: true,
      }),
    );
    if (Result.isFailure(outcome)) {
      if (outcome.failure.code === "conflict")
        deps.journal?.(Number(run.itemId), "conflict", outcome.failure.files.join(", "));
      if (outcome.failure.code !== "nothingToLand") fail(describe(outcome.failure));
      await finish(project, run, task, headSha, headSha);
      return;
    }
    await finish(project, run, task, headSha, outcome.success.sha);
    deps.journal?.(Number(run.itemId), "pushed", outcome.success.sha);
  }

  async function approve(project: ProjectRow, input: ProjectApproveInput): Promise<void> {
    await exclusive(project.channelId, async () => {
      const run = waiting(project, input.itemId);
      try {
        await landRun(project, run, input.headSha);
        deps.journal?.(Number(run.itemId), "approved", "");
      } catch (error) {
        deps.store.updateRun({ ...run, error: error instanceof Error ? error.message : String(error) });
        throw error;
      }
    });
  }

  async function sendBack(project: ProjectRow, input: ProjectSendBackInput): Promise<void> {
    const reason = input.reason.trim();
    if (reason === "" || reason.length > REASON_LIMIT) fail(sourceText("error.projects.reasonInvalid"));
    await exclusive(project.channelId, async () => {
      const run = waiting(project, input.itemId);
      if (input.rule !== undefined) await appendProjectRule(deps.rules, project.channelId, input.rule);
      const itemId = Number(run.itemId);
      const previous = board.getItem(itemId)?.item.state;
      moveItem(itemId, "Active");
      const resumed: ProjectRunRow = { ...run, state: "running", endedAt: null };
      deps.store.updateRun(resumed);
      try {
        await deps.bot.resume(resumed, reason);
        deps.journal?.(itemId, "sent back", reason);
      } catch (error) {
        if (previous !== undefined) moveItem(itemId, previous);
        const message = error instanceof Error ? error.message : String(error);
        deps.store.updateRun({ ...run, error: message });
        throw error;
      }
    });
  }

  async function worktreeSize(project: ProjectRow, itemId: number): Promise<number> {
    return perform(deps.git.size(taskOf(project, latest(project, itemId))));
  }

  async function removeWorktree(project: ProjectRow, itemId: number): Promise<void> {
    await exclusive(project.channelId, async () => {
      const run = latest(project, itemId);
      if (!REMOVABLE.has(run.state)) fail(sourceText("error.projects.worktreeBusy"));
      await perform(
        deps.git.closeTask(taskOf(project, run), {
          root: project.rootPath,
          mainBranch: project.mainBranch,
          force: true,
        }),
      );
    });
  }

  async function worktreeFile(project: ProjectRow, itemId: number, path: string): Promise<string> {
    return pathInWorktree(latest(project, itemId).worktreePath, path);
  }

  async function listFiles(project: ProjectRow, itemId: number): Promise<string[]> {
    return perform(deps.git.listFiles(taskOf(project, waiting(project, itemId))));
  }

  async function readFile(project: ProjectRow, itemId: number, path: string): Promise<ProjectFileText> {
    return readWorktreeText(waiting(project, itemId).worktreePath, path);
  }

  async function saveFiles(project: ProjectRow, input: ProjectSaveFilesInput): Promise<void> {
    await exclusive(project.channelId, async () => {
      const run = waiting(project, input.itemId);
      const task = taskOf(project, run);
      const status = await perform(deps.git.status(task));
      if (status.dirty) fail(sourceText("error.projects.reviewDirty"));
      if (status.headSha !== input.headSha || (run.headSha !== null && run.headSha !== input.headSha))
        fail(sourceText("error.projects.reviewMoved"));
      const files = input.files.map((file) => file.path);
      const written = await writeWorktreeTexts(run.worktreePath, input.files);
      let headSha: string | null;
      try {
        headSha = await perform(
          deps.git.commitPersonEdit(task, { message: `Edit ${files.join(", ")}`.slice(0, 200), files }),
        );
      } catch (error) {
        await written.restore();
        throw error;
      }
      if (headSha === null) fail(sourceText("error.projects.fileNoChange"));
      const fresh = deps.store.runById(run.runId);
      if (fresh?.state === "waiting" && fresh.error !== null) deps.store.updateRun({ ...fresh, error: null });
      deps.journal?.(Number(run.itemId), "edited", files.join(", "));
    });
    await deps.bot.tick(project.channelId);
  }

  return { approve, sendBack, worktreeSize, removeWorktree, worktreeFile, listFiles, readFile, saveFiles };
}

export type ProjectApproval = ReturnType<typeof createProjectApproval>;
