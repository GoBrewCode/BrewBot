import { randomUUID } from "node:crypto";
import { basename } from "node:path";
import {
  PROJECT_THREAD_LIMIT,
  type ProjectActivity,
  type ProjectApproveInput,
  type ProjectAttachInput,
  type ProjectCreateInput,
  type ProjectFileInput,
  type ProjectFileText,
  type ProjectFolderChoice,
  type ProjectGitState,
  type ProjectModels,
  type ProjectOverview,
  type ProjectReplanInput,
  type ProjectReview,
  type ProjectReviewInput,
  type ProjectSaveFilesInput,
  type ProjectSendBackInput,
  type ProjectSummary,
  type ProjectTaskActionInput,
  type ProjectUnassignedWork,
  type ProjectUpdateInput,
  type ProjectWorktreeSize,
} from "@brewbot/contracts/ipc";
import { sourceText } from "@brewbot/i18n/source";
import { projectActivity, projectOverviews } from "./project-activity";
import type { ProjectApproval } from "./project-approval";
import { isBranchNameSyntaxValid } from "./project-branch";
import type { ProjectGitInspector } from "./project-git";
import type { ProjectJournal } from "./project-journal";
import { type ProjectReviewGit, projectReview } from "./project-review";
import type { ProjectRow, ProjectStore } from "./project-store";

export interface ProjectChannelPort {
  exists(channelId: string): boolean;
  channel(channelId: string): { name: string; archived: boolean } | null;
  folders(channelId: string): string[];
  setFolders(channelId: string, folders: string[]): Promise<void>;
  create(channelId: string, input: { name: string; memberAgentIds: string[]; leadAgentId: string }): Promise<void>;
  archive(channelId: string): Promise<void>;
  restore(channelId: string): Promise<void>;
  remove(channelId: string): Promise<void>;
  clearInstructions(channelId: string): Promise<void>;
}

export interface ProjectTaskControl {
  stopTask(channelId: string, itemId: string): Promise<void>;
  resumeTask(channelId: string, itemId: string): Promise<void>;
  replan(channelId: string, goalId: string, message: string): Promise<void>;
}

export interface ProjectServiceDependencies {
  store: ProjectStore;
  approval: ProjectApproval;
  tasks: ProjectTaskControl;
  journal?: ProjectJournal | undefined;
  git: ProjectGitInspector;
  reviewGit: ProjectReviewGit;
  channels: ProjectChannelPort;
  realFolder(path: string): Promise<string>;
  isDirectory(path: string): Promise<boolean>;
  protectedFolder(path: string): Promise<boolean>;
  homeFolder: string;
  now?: () => string;
  newChannelId?: () => string;
}

const TOKEN_TTL_MS = 30 * 60 * 1000;
const NAME_LIMIT = 80;
const BRANCH_LIMIT = 255;
const COMMAND_LIMIT = 1000;
const DONE_WHEN_LIMIT = 4000;
const MODEL_LIMIT = 200;

function fail(message: string): never {
  throw new Error(message);
}

function text(value: string, limit: number, message: string): string {
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > limit) fail(message);
  return trimmed;
}

function nullableText(value: string | null, limit: number, message: string): string | null {
  return value === null ? null : text(value, limit, message);
}

function checkedModels(models: ProjectModels): ProjectModels {
  return {
    light: nullableText(models.light, MODEL_LIMIT, sourceText("error.projects.modelInvalid")),
    medium: nullableText(models.medium, MODEL_LIMIT, sourceText("error.projects.modelInvalid")),
    heavy: nullableText(models.heavy, MODEL_LIMIT, sourceText("error.projects.modelInvalid")),
  };
}

export function createProjectService(deps: ProjectServiceDependencies) {
  const { store, git, channels } = deps;
  const now = deps.now ?? (() => new Date().toISOString());
  const newChannelId = deps.newChannelId ?? (() => randomUUID());
  const pending = new Map<string, { path: string; expires: number }>();

  function takeFolder(token: string): string {
    const entry = pending.get(token);
    if (!entry || entry.expires < Date.now()) {
      pending.delete(token);
      fail(sourceText("error.projects.tokenExpired"));
    }
    return entry.path;
  }

  function branchOf(value: string, limit: number, message: string): string {
    const name = text(value, limit, message);
    if (!isBranchNameSyntaxValid(name)) fail(message);
    return name;
  }

  async function assertBranch(root: string, name: string): Promise<void> {
    const state = await git.inspect(root);
    if (state.kind !== "git" || !state.hasCommits) return;
    if (!(await git.hasBranch(root, name))) fail(sourceText("error.projects.branchInvalid"));
  }

  async function summaryOf(row: ProjectRow): Promise<ProjectSummary> {
    return {
      channelId: row.channelId,
      name: channels.channel(row.channelId)?.name ?? "",
      rootPath: row.rootPath,
      folderMissing: !(await deps.isDirectory(row.rootPath)),
      mainBranch: row.mainBranch,
      mode: row.mode,
      testCommand: row.testCommand,
      doneWhen: row.doneWhen,
      threadLimit: row.threadLimit,
      models: row.models,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  function loadSummary(channelId: string): Promise<ProjectSummary> {
    const row = store.get(channelId);
    if (!row) fail(sourceText("error.projects.projectMissing"));
    return summaryOf(row);
  }

  async function bindingRoot(path: string, state: ProjectGitState, useRepoRoot: boolean): Promise<string> {
    if (state.kind === "notGit") fail(sourceText("error.projects.notGit"));
    if (state.kind === "bare" || state.mainRoot === null) fail(sourceText("error.projects.bareRepo"));
    const root = await deps.realFolder(state.mainRoot);
    if (root !== path && !useRepoRoot) fail(sourceText("error.projects.notRepoRoot"));
    if (root === deps.homeFolder || (await deps.protectedFolder(root)))
      fail(sourceText("error.projects.protectedFolder"));
    return root;
  }

  function newRow(channelId: string, root: string, mainBranch: string, mode: ProjectRow["mode"]): ProjectRow {
    const stamp = now();
    return {
      channelId,
      rootPath: root,
      mainBranch,
      mode,
      testCommand: null,
      doneWhen: null,
      threadLimit: PROJECT_THREAD_LIMIT.fallback,
      models: { light: null, medium: null, heavy: null },
      createdAt: stamp,
      updatedAt: stamp,
    };
  }

  function projectRowOf(channelId: string): ProjectRow {
    const row = store.get(channelId);
    if (!row) fail(sourceText("error.projects.projectMissing"));
    return row;
  }

  return {
    async prepareFolder(picked: string): Promise<ProjectFolderChoice> {
      const path = await deps.realFolder(picked);
      if (!(await deps.isDirectory(path))) fail(sourceText("error.openfactory.folderMissing"));
      if (path === deps.homeFolder || (await deps.protectedFolder(path)))
        fail(sourceText("error.projects.protectedFolder"));
      const token = randomUUID();
      pending.set(token, { path, expires: Date.now() + TOKEN_TTL_MS });
      return { token, path, suggestedName: basename(path), git: await git.inspect(path) };
    },

    async initFolder(token: string): Promise<ProjectFolderChoice> {
      const path = takeFolder(token);
      if ((await git.inspect(path)).kind === "notGit") await git.init(path);
      return { token, path, suggestedName: basename(path), git: await git.inspect(path) };
    },

    async create(input: ProjectCreateInput): Promise<ProjectSummary> {
      const name = text(input.name, NAME_LIMIT, sourceText("error.projects.nameInvalid"));
      const mainBranch = branchOf(input.mainBranch, BRANCH_LIMIT, sourceText("error.projects.branchInvalid"));
      if (!input.memberAgentIds.includes(input.leadAgentId)) fail(sourceText("error.projects.leadNotMember"));
      const path = takeFolder(input.token);
      const root = await bindingRoot(path, await git.inspect(path), input.useRepoRoot);
      await assertBranch(root, mainBranch);
      const known = store.byRoot(root);
      if (known) {
        pending.delete(input.token);
        if (channels.channel(known.channelId)?.archived) await channels.restore(known.channelId);
        return summaryOf(known);
      }
      const channelId = newChannelId();
      await channels.create(channelId, { name, memberAgentIds: input.memberAgentIds, leadAgentId: input.leadAgentId });
      try {
        await channels.setFolders(channelId, [root]);
        store.insert(newRow(channelId, root, mainBranch, input.mode));
      } catch (error) {
        await channels.remove(channelId).catch(() => undefined);
        throw error;
      }
      pending.delete(input.token);
      return loadSummary(channelId);
    },

    async attachFolder(input: ProjectAttachInput): Promise<ProjectSummary> {
      const mainBranch = branchOf(input.mainBranch, BRANCH_LIMIT, sourceText("error.projects.branchInvalid"));
      if (!channels.exists(input.channelId)) fail(sourceText("error.projects.channelMissing"));
      if (channels.channel(input.channelId)?.archived) fail(sourceText("error.projects.channelArchived"));
      const existing = store.get(input.channelId);
      if (existing && (await deps.isDirectory(existing.rootPath)))
        fail(sourceText("error.projects.channelAlreadyProject"));
      const path = takeFolder(input.token);
      const root = await bindingRoot(path, await git.inspect(path), input.useRepoRoot);
      await assertBranch(root, mainBranch);
      const known = store.byRoot(root);
      if (known && known.channelId !== input.channelId) fail(sourceText("error.projects.folderInOtherProject"));
      const before = channels.folders(input.channelId);
      const previous = existing?.rootPath ?? null;
      await channels.setFolders(input.channelId, [
        ...before.filter((folder) => folder !== root && folder !== previous),
        root,
      ]);
      try {
        if (existing) {
          store.update(
            input.channelId,
            {
              mainBranch,
              mode: input.mode,
              testCommand: existing.testCommand,
              doneWhen: existing.doneWhen,
              threadLimit: existing.threadLimit,
              models: existing.models,
            },
            now(),
            root,
          );
        } else {
          store.transaction(() => {
            store.insert(newRow(input.channelId, root, mainBranch, input.mode));
            store.unapproveTasks(input.channelId);
          });
        }
      } catch (error) {
        await channels.setFolders(input.channelId, before).catch(() => undefined);
        throw error;
      }
      if (!input.keepInstructions) await channels.clearInstructions(input.channelId);
      pending.delete(input.token);
      return loadSummary(input.channelId);
    },

    async unassignedWork(): Promise<ProjectUnassignedWork[]> {
      return store.unassignedTaskCounts().flatMap(({ channelId, taskCount }) => {
        const channel = channels.channel(channelId);
        if (channel === null || channel.archived) return [];
        return [{ channelId, name: channel.name, taskCount }];
      });
    },

    async list(): Promise<ProjectSummary[]> {
      const rows = store.list().filter((row) => channels.channel(row.channelId)?.archived === false);
      return Promise.all(rows.map((row) => summaryOf(row)));
    },

    async update(input: ProjectUpdateInput): Promise<ProjectSummary> {
      const row = store.get(input.channelId);
      if (!row) fail(sourceText("error.projects.projectMissing"));
      if (input.threadLimit !== undefined && !Number.isInteger(input.threadLimit))
        fail(sourceText("error.projects.threadLimitInvalid"));
      const limit = input.threadLimit ?? row.threadLimit;
      if (limit < PROJECT_THREAD_LIMIT.min || limit > PROJECT_THREAD_LIMIT.max)
        fail(sourceText("error.projects.threadLimitInvalid"));
      const mainBranch =
        input.mainBranch === undefined
          ? row.mainBranch
          : branchOf(input.mainBranch, BRANCH_LIMIT, sourceText("error.projects.branchInvalid"));
      if (mainBranch !== row.mainBranch) await assertBranch(row.rootPath, mainBranch);
      store.update(
        input.channelId,
        {
          mainBranch,
          mode: input.mode ?? row.mode,
          testCommand:
            input.testCommand === undefined
              ? row.testCommand
              : nullableText(input.testCommand, COMMAND_LIMIT, sourceText("error.projects.commandInvalid")),
          doneWhen:
            input.doneWhen === undefined
              ? row.doneWhen
              : nullableText(input.doneWhen, DONE_WHEN_LIMIT, sourceText("error.projects.doneWhenInvalid")),
          threadLimit: limit,
          models: input.models === undefined ? row.models : checkedModels(input.models),
        },
        now(),
      );
      return loadSummary(input.channelId);
    },

    async archive(channelId: string): Promise<void> {
      if (!store.get(channelId)) fail(sourceText("error.projects.projectMissing"));
      await channels.archive(channelId);
    },

    rootOf(channelId: string): string {
      const row = store.get(channelId);
      if (!row) fail(sourceText("error.projects.channelMissing"));
      return row.rootPath;
    },

    async overview(): Promise<ProjectOverview[]> {
      const rows = store.list().filter((row) => channels.channel(row.channelId)?.archived === false);
      return projectOverviews(store, rows, new Date(now()));
    },

    async activity(channelId: string): Promise<ProjectActivity> {
      const row = store.get(channelId);
      if (!row) fail(sourceText("error.projects.projectMissing"));
      return projectActivity(store, row, new Date(now()));
    },

    async review(input: ProjectReviewInput): Promise<ProjectReview> {
      const row = store.get(input.channelId);
      if (!row) fail(sourceText("error.projects.projectMissing"));
      return projectReview({ store, git: deps.reviewGit, inspect: (folder) => git.inspect(folder) }, row, input);
    },

    async approve(input: ProjectApproveInput): Promise<void> {
      await deps.approval.approve(projectRowOf(input.channelId), input);
    },

    async sendBack(input: ProjectSendBackInput): Promise<void> {
      await deps.approval.sendBack(projectRowOf(input.channelId), input);
    },

    async replan(input: ProjectReplanInput): Promise<void> {
      projectRowOf(input.channelId);
      await deps.tasks.replan(input.channelId, String(input.goalId), input.message);
    },

    async stopTask(input: ProjectTaskActionInput): Promise<void> {
      projectRowOf(input.channelId);
      await deps.tasks.stopTask(input.channelId, String(input.itemId));
      deps.journal?.(input.itemId, "stopped", "");
    },

    async resumeTask(input: ProjectTaskActionInput): Promise<void> {
      projectRowOf(input.channelId);
      await deps.tasks.resumeTask(input.channelId, String(input.itemId));
      deps.journal?.(input.itemId, "resumed", "");
    },

    async worktreeSize(input: ProjectReviewInput): Promise<ProjectWorktreeSize> {
      return { bytes: await deps.approval.worktreeSize(projectRowOf(input.channelId), input.itemId) };
    },

    async removeWorktree(input: ProjectReviewInput): Promise<void> {
      await deps.approval.removeWorktree(projectRowOf(input.channelId), input.itemId);
    },

    async worktreeFile(input: ProjectFileInput): Promise<string> {
      return deps.approval.worktreeFile(projectRowOf(input.channelId), input.itemId, input.path);
    },

    async listFiles(input: ProjectReviewInput): Promise<string[]> {
      return deps.approval.listFiles(projectRowOf(input.channelId), input.itemId);
    },

    async readFile(input: ProjectFileInput): Promise<ProjectFileText> {
      return deps.approval.readFile(projectRowOf(input.channelId), input.itemId, input.path);
    },

    async saveFiles(input: ProjectSaveFilesInput): Promise<void> {
      await deps.approval.saveFiles(projectRowOf(input.channelId), input);
    },
  };
}

export type ProjectService = ReturnType<typeof createProjectService>;
