import { randomUUID } from "node:crypto";
import { isAbsolute, relative } from "node:path";
import { PROJECT_THREAD_LIMIT, type ProjectModels, SLPC_MAX_ROUNDS } from "@brewbot/contracts/ipc";
import { sourceText } from "@brewbot/i18n/source";
import { Effect, Result } from "effect";
import type { ProjectGit, ProjectGitTask } from "../project-git/project-git";

export type SchedulerGit = Pick<
  ProjectGit,
  "commitTask" | "commits" | "testTask" | "openTask" | "status" | "mergeMain"
>;

import type { ConfineTest } from "../project-git/project-git-core";
import type { ProjectGitError } from "../project-git/project-git-errors";
import type { ProjectJournal } from "./project-journal";
import {
  modelFor,
  offLead,
  type PlannedTask,
  parsePlan,
  parseReview,
  planStarts,
  type ReviewReport,
  type RunCandidate,
} from "./project-plan";
import {
  conflictPrompt,
  continuePrompt,
  personEditsNote,
  planPrompt,
  planRetryPrompt,
  resumePrompt,
  reviewPrompt,
  reviewRetryPrompt,
  reworkPrompt,
  taskPrompt,
} from "./project-prompt";
import { conflictFilesOf } from "./project-review";
import type { ProjectPlanThread, ProjectRunRow, ProjectRunState, ProjectStore } from "./project-store";

export interface SchedulerItem {
  id: number;
  title: string;
  description: string;
  criteria: string;
  state: string;
  assigneeAgentId: string | null;
  approvedAt: string | null;
  goal: boolean;
}

export interface SchedulerBoard {
  items(channelId: string): SchedulerItem[];
  note(channelId: string, itemId: string, detail: string): void;
  createTask(channelId: string, goalId: string, task: PlannedTask): string;
  activate(channelId: string, itemId: string): void;
  planned(channelId: string, itemIds: string[]): void;
}

export interface SchedulerTurnEnd {
  agentId: string;
  taskId: string;
  turnId: string;
  outcome: string;
}

export interface SchedulerAgent {
  name(agentId: string): string;
  oneTurnAtATime(agentId: string): boolean;
  cheaperModel(agentId: string): string | null;
  openThread(input: {
    agentId: string;
    projectChannelId: string;
    itemId: string;
    title: string;
    text: string;
    workspacePath: string;
    blockedFolders: string[];
    model: string | null;
  }): Promise<string>;
  send(input: { agentId: string; taskId: string; itemId: string; text: string }): Promise<void>;
  lastAnswer(agentId: string, taskId: string): string | null;
  threadExists(agentId: string, taskId: string): boolean;
  stop(agentId: string, taskId: string): Promise<void>;
  usage(agentId: string, taskId: string): { tokensJson: string | null; costUsd: number | null } | null;
  onTurnEnd(listener: (event: SchedulerTurnEnd) => void): () => void;
}

export interface ProjectSchedulerDeps {
  store: ProjectStore;
  git: SchedulerGit;
  agent: SchedulerAgent;
  board: SchedulerBoard;
  confine: ConfineTest;
  scratchFolder(channelId: string): string;
  channelRules(channelId: string): string;
  /** The table of contents of the project documents for one item. Empty without documents. */
  documents(channelId: string, itemId: string): string[];
  /** The folder of the project documents. Every project thread may read it, never write it. */
  documentsFolder(channelId: string): string;
  journal?: ProjectJournal | undefined;
  report?: (error: unknown) => void;
  isArchived?: (channelId: string) => boolean;
  mayStart?: (channelId: string) => boolean;
  now?: () => string;
  newId?: () => string;
}

const ALL_STATES = ["opening", "running", "review", "waiting", "landed", "failed", "dropped"] as const;
const SKIPPED_STATES = ["Closed", "Removed", "Resolved"];
const TEXT_LIMIT = 4000;
const RESTART_NOTE =
  "An earlier run of this task was stopped. Its work copy still holds its changes. Check the worktree state, then continue.";

const isOpenState = (state: ProjectRunState): boolean =>
  state === "opening" || state === "running" || state === "review";
const isHoldState = (state: ProjectRunState): boolean => isOpenState(state) || state === "waiting";

const cut = (text: string, limit = TEXT_LIMIT): string => (text.length > limit ? `${text.slice(0, limit)}…` : text);

const firstLine = (text: string): string => text.split("\n")[0] ?? "";

const describe = (error: unknown): string => (error instanceof Error ? error.message : String(error));

const noop = (): undefined => undefined;

function isInside(root: string, folder: string): boolean {
  const rel = relative(root, folder);
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
}

function criteriaLines(text: string): string[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");
}

async function git<A>(effect: Effect.Effect<A, ProjectGitError>): Promise<A> {
  const result = await Effect.runPromise(Effect.result(effect));
  if (Result.isFailure(result)) throw new Error(result.failure.message);
  return result.success;
}

type PlanLookup = ReturnType<ProjectStore["planOf"]>;

export function createProjectScheduler(deps: ProjectSchedulerDeps) {
  const { store, agent, board, confine } = deps;
  const now = deps.now ?? (() => new Date().toISOString());
  const newId = deps.newId ?? (() => randomUUID());
  const report = deps.report ?? noop;
  const queues = new Map<string, Promise<void>>();
  const notes = new Map<string, string>();
  const reviewAttempts = new Map<string, number>();
  const blocked = new Map<string, string>();
  const stalled = new Map<string, string | null>();
  const keyOf = (channelId: string, itemId: string): string => `${channelId}:${itemId}`;
  let disposed = false;
  const testRuns = new Map<string, AbortController>();

  function enqueue<T>(channelId: string, job: () => Promise<T>): Promise<T> {
    const result = (queues.get(channelId) ?? Promise.resolve()).then(job);
    queues.set(channelId, result.then(noop, noop));
    return result;
  }

  function note(channelId: string, itemId: string, detail: string): void {
    const key = `${channelId}:${itemId}`;
    if (notes.get(key) === detail) return;
    notes.set(key, detail);
    board.note(channelId, itemId, detail);
  }

  function criteriaOf(channelId: string, item: SchedulerItem | undefined): string {
    return item?.criteria.trim() ? item.criteria : (store.get(channelId)?.doneWhen ?? "");
  }

  function failPlan(channelId: string, goalId: string, detail: string): void {
    store.setPlanFailure(channelId, goalId, detail);
    note(channelId, goalId, detail);
  }

  function itemsOf(channelId: string): Map<string, SchedulerItem> {
    return new Map(board.items(channelId).map((item) => [String(item.id), item]));
  }

  function save(run: ProjectRunRow): void {
    const usage = run.threadTaskId === null ? null : agent.usage(run.agentId, run.threadTaskId);
    if (usage) {
      run.tokensJson = usage.tokensJson;
      run.costUsd = usage.costUsd;
    }
    store.updateRun(run);
  }

  function waitWith(run: ProjectRunRow, reason: string): void {
    run.state = "waiting";
    run.error = cut(reason);
    if (reason === sourceText("error.projects.runStopped")) stalled.delete(run.runId);
    else stalled.set(run.runId, run.error);
    save(run);
    note(run.channelId, run.itemId, sourceText("error.projects.needsYou", { reason }));
  }

  function taskOf(run: ProjectRunRow, rootPath: string): ProjectGitTask {
    return { root: rootPath, path: run.worktreePath, branch: run.branch, baseSha: run.baseSha };
  }

  async function personEdits(run: ProjectRunRow, rootPath: string): Promise<string> {
    const commits = await git(deps.git.commits(taskOf(run, rootPath)));
    return personEditsNote([...new Set(commits.filter((commit) => commit.byPerson).flatMap((commit) => commit.files))]);
  }

  function dependenciesOf(run: ProjectRunRow, items: Map<string, SchedulerItem>, planOf: PlanLookup) {
    return (planOf.get(run.itemId)?.dependsOn ?? []).map((id) => {
      const latest = store.latestRun(run.channelId, id);
      return {
        title: items.get(id)?.title ?? id,
        answer: latest?.threadTaskId ? agent.lastAnswer(latest.agentId, latest.threadTaskId) : null,
      };
    });
  }

  async function openWork(
    run: ProjectRunRow,
    items: Map<string, SchedulerItem>,
    rootPath: string,
    models: ProjectModels,
    planOf: PlanLookup,
    history: string | null,
  ): Promise<void> {
    const item = items.get(run.itemId);
    const entry = planOf.get(run.itemId);
    const choice = modelFor(run.difficulty, models, agent.cheaperModel(run.agentId));
    try {
      const taskId = await agent.openThread({
        agentId: run.agentId,
        projectChannelId: run.channelId,
        itemId: run.itemId,
        title: item?.title ?? run.itemId,
        text: taskPrompt({
          title: item?.title ?? run.itemId,
          description: item?.description ?? "",
          criteria: criteriaOf(run.channelId, item),
          files: entry?.files ?? [],
          mainBranch: store.get(run.channelId)?.mainBranch ?? "main",
          testCommand: store.get(run.channelId)?.testCommand ?? null,
          rules: deps.channelRules(run.channelId),
          dependencies: dependenciesOf(run, items, planOf),
          history,
          documents: deps.documents(run.channelId, run.itemId),
        }),
        workspacePath: run.worktreePath,
        blockedFolders: [rootPath, deps.documentsFolder(run.channelId)],
        model: choice.model,
      });
      run.threadTaskId = taskId;
      run.state = "running";
      run.error = null;
      run.endedAt = null;
      save(run);
      board.activate(run.channelId, run.itemId);
      note(run.channelId, run.itemId, sourceText("error.projects.runStarted", { source: choice.source }));
    } catch (error) {
      waitWith(run, sourceText("error.projects.runNotStarted", { reason: describe(error) }));
    }
  }

  function reviewText(run: ProjectRunRow, items: Map<string, SchedulerItem>): string {
    const item = items.get(run.itemId);
    return reviewPrompt({
      title: item?.title ?? run.itemId,
      criteria: criteriaLines(criteriaOf(run.channelId, item)),
      branch: run.branch,
      mainBranch: store.get(run.channelId)?.mainBranch ?? "main",
      rules: deps.channelRules(run.channelId),
      documents: deps.documents(run.channelId, run.itemId),
    });
  }

  async function startReview(run: ProjectRunRow, items: Map<string, SchedulerItem>, rootPath: string): Promise<void> {
    const item = items.get(run.itemId);
    const facts = store.channelFacts().get(run.channelId);
    const reviewer = facts?.agentIds.find((id) => id !== run.agentId) ?? run.agentId;
    run.state = "review";
    save(run);
    try {
      const taskId = await agent.openThread({
        agentId: reviewer,
        projectChannelId: run.channelId,
        itemId: run.itemId,
        title: `Review: ${item?.title ?? run.itemId}`,
        text: reviewText(run, items),
        workspacePath: run.worktreePath,
        blockedFolders: [rootPath, deps.documentsFolder(run.channelId)],
        model: null,
      });
      run.reviewThreadId = taskId;
      run.reviewAgentId = reviewer;
      save(run);
    } catch (error) {
      waitWith(run, sourceText("error.projects.runReviewCannotStart", { reason: describe(error) }));
    }
  }

  async function reworkOrWait(
    run: ProjectRunRow,
    reason: string,
    items: Map<string, SchedulerItem>,
    rootPath: string,
    models: ProjectModels,
    planOf: PlanLookup,
  ): Promise<void> {
    if (run.round >= SLPC_MAX_ROUNDS) {
      waitWith(run, sourceText("error.projects.runNoRounds", { rounds: SLPC_MAX_ROUNDS, reason: firstLine(reason) }));
      return;
    }
    run.round += 1;
    run.state = "running";
    run.error = null;
    save(run);
    note(run.channelId, run.itemId, sourceText("error.projects.runRound", { round: run.round, max: SLPC_MAX_ROUNDS }));
    const rework = reworkPrompt(
      reason,
      run.round,
      SLPC_MAX_ROUNDS,
      deps.channelRules(run.channelId),
      deps.documents(run.channelId, run.itemId),
    );
    const text = `${await personEdits(run, rootPath)}${rework}`;
    if (run.threadTaskId === null || !agent.threadExists(run.agentId, run.threadTaskId)) {
      await openWork(run, items, rootPath, models, planOf, text);
      return;
    }
    await agent.send({ agentId: run.agentId, taskId: run.threadTaskId, itemId: run.itemId, text });
  }

  async function finishWork(
    run: ProjectRunRow,
    items: Map<string, SchedulerItem>,
    row: { rootPath: string; testCommand: string | null; models: ProjectModels },
  ): Promise<void> {
    const item = items.get(run.itemId);
    const task = taskOf(run, row.rootPath);
    const head = await git(
      deps.git.commitTask(task, { message: item?.title ?? run.itemId, author: agent.name(run.agentId) }),
    );
    if (head === null) {
      waitWith(run, sourceText("error.projects.runNoChange"));
      return;
    }
    const commits = await git(deps.git.commits(task));
    const entry = commits.find((commit) => commit.sha === head);
    run.headSha = head;
    run.added = commits.reduce((sum, commit) => sum + commit.added, 0);
    run.removed = commits.reduce((sum, commit) => sum + commit.removed, 0);
    if (entry)
      store.recordCommits([
        {
          sha: head,
          channelId: run.channelId,
          runId: run.runId,
          itemId: run.itemId,
          agentId: run.agentId,
          subject: entry.title,
          added: entry.added,
          removed: entry.removed,
          committedAt: entry.time || now(),
        },
      ]);
    if (row.testCommand !== null) {
      run.testStatus = null;
      run.testLog = null;
      save(run);
      startTests(run, row.testCommand, head);
      return;
    }
    await startReview(run, items, row.rootPath);
  }

  function cancelTests(runId: string): void {
    const running = testRuns.get(runId);
    if (!running) return;
    testRuns.delete(runId);
    running.abort();
  }

  function startTests(run: ProjectRunRow, command: string, head: string): void {
    const task = taskOf(run, store.get(run.channelId)?.rootPath ?? "");
    cancelTests(run.runId);
    const controller = new AbortController();
    testRuns.set(run.runId, controller);
    const current = () => !controller.signal.aborted && testRuns.get(run.runId) === controller;
    void git(deps.git.testTask(task, command, confine, controller.signal))
      .then(
        (result) =>
          enqueue(run.channelId, async () => {
            if (!current() || result.status === "aborted") return;
            testRuns.delete(run.runId);
            const fresh = store.runById(run.runId);
            if (fresh?.state !== "running" || fresh.headSha !== head) return;
            const row = store.get(run.channelId);
            if (!row) return;
            fresh.testStatus = result.status;
            fresh.testLog = result.status === "failed" ? cut(result.log) || "The test failed without output." : null;
            if (result.status === "unavailable") {
              save(fresh);
              waitWith(fresh, sourceText("error.projects.runTestUnavailable"));
              return;
            }
            if (result.status === "failed" || result.status === "timeout") {
              save(fresh);
              await reworkOrWait(
                fresh,
                `Test ${result.status}.\n${fresh.testLog ?? ""}`,
                itemsOf(run.channelId),
                row.rootPath,
                row.models,
                store.planOf(run.channelId),
              );
              return;
            }
            await startReview(fresh, itemsOf(run.channelId), row.rootPath);
          }),
        (error: unknown) =>
          enqueue(run.channelId, async () => {
            if (!current()) return;
            testRuns.delete(run.runId);
            const fresh = store.runById(run.runId);
            if (fresh?.state === "running" && fresh.headSha === head) waitWith(fresh, describe(error));
          }),
      )
      .catch(report);
  }

  async function dropRun(run: ProjectRunRow, reason: string): Promise<void> {
    cancelTests(run.runId);
    run.state = "dropped";
    run.error = cut(reason);
    run.endedAt = now();
    save(run);
    note(run.channelId, run.itemId, reason);
    reviewAttempts.delete(run.reviewThreadId ?? "");
    await stopThreads(run);
  }

  function forget(run: ProjectRunRow): void {
    notes.delete(keyOf(run.channelId, run.itemId));
    blocked.delete(keyOf(run.channelId, run.itemId));
    reviewAttempts.delete(run.reviewThreadId ?? "");
  }

  async function tickNow(channelId: string): Promise<void> {
    const row = store.get(channelId);
    if (!row || deps.isArchived?.(channelId)) return;
    for (const run of store.latestRunsOf(channelId)) if (run.state === "landed" || run.state === "dropped") forget(run);
    const items = itemsOf(channelId);
    const facts = store.channelFacts().get(channelId);
    const members = new Set(facts?.agentIds ?? []);
    for (const run of store.runsInState(channelId, ALL_STATES)) {
      if (!isHoldState(run.state)) continue;
      try {
        const item = items.get(run.itemId);
        if (item === undefined || item.state === "Removed") {
          await dropRun(run, sourceText("error.projects.runItemRemoved"));
          continue;
        }
        if (!members.has(run.agentId)) await dropRun(run, sourceText("error.projects.runBotLeft"));
      } catch (error) {
        report(error);
      }
    }
    for (const run of store.runsInState(channelId, ["waiting"])) {
      if (run.headSha === null || run.error !== null) continue;
      try {
        const live = await git(deps.git.status(taskOf(run, row.rootPath)));
        if (live.headSha === run.headSha || live.dirty) continue;
        run.headSha = live.headSha;
        run.testStatus = null;
        run.testLog = null;
        run.state = "running";
        save(run);
        if (row.testCommand !== null) startTests(run, row.testCommand, live.headSha);
        else await startReview(run, itemsOf(channelId), row.rootPath);
      } catch (error) {
        report(error);
      }
    }
    if (deps.mayStart?.(channelId) === false) return;
    const planOf = store.planOf(channelId);
    const runs = store.runsInState(channelId, ALL_STATES);
    const latest = new Map<string, ProjectRunRow>();
    for (const run of store.latestRunsOf(channelId)) latest.set(run.itemId, run);
    const done = new Set<string>();
    for (const item of items.values()) if (item.state === "Closed") done.add(String(item.id));
    for (const [itemId, run] of latest) if (run.state === "landed") done.add(itemId);

    const candidates: RunCandidate[] = [];
    for (const item of items.values()) {
      const itemId = String(item.id);
      if (item.goal || item.approvedAt === null || item.assigneeAgentId === null) continue;
      if (SKIPPED_STATES.includes(item.state) || blocked.has(keyOf(channelId, itemId))) continue;
      if (!members.has(item.assigneeAgentId)) continue;
      const previous = latest.get(itemId);
      if (previous !== undefined && previous.state !== "dropped") continue;
      const entry = planOf.get(itemId);
      candidates.push({
        itemId,
        agentId: item.assigneeAgentId,
        approvedAt: item.approvedAt,
        dependsOn: entry?.dependsOn ?? [],
        files: entry?.files ?? [],
      });
    }
    candidates.sort((a, b) => a.approvedAt.localeCompare(b.approvedAt) || Number(a.itemId) - Number(b.itemId));

    const holding = runs.filter((run) => isHoldState(run.state));
    const busyFiles = new Map<string, string>();
    for (const run of holding) for (const file of planOf.get(run.itemId)?.files ?? []) busyFiles.set(file, run.itemId);
    const openRuns = runs.filter((run) => isOpenState(run.state));
    const openByAgent = new Map<string, number>();
    const slots = openRuns
      .flatMap((run) => [
        run.agentId,
        run.state === "review" && typeof run.reviewAgentId === "string" ? run.reviewAgentId : null,
      ])
      .filter((id): id is string => id !== null);
    for (const id of slots) openByAgent.set(id, (openByAgent.get(id) ?? 0) + 1);
    const oneTurnAgents = new Set(
      [...candidates.map((candidate) => candidate.agentId), ...slots].filter((id) => agent.oneTurnAtATime(id)),
    );
    const plan = planStarts({
      candidates,
      done,
      busyFiles,
      openCount: openRuns.length,
      limit: Math.min(row.threadLimit, PROJECT_THREAD_LIMIT.max),
      openByAgent,
      oneTurnAgents,
    });
    for (const candidate of plan.start) {
      const item = items.get(candidate.itemId);
      if (!item) continue;
      try {
        await startRun(channelId, item, row, planOf, items);
      } catch (error) {
        report(error);
      }
    }
    const holds = [
      ...plan.holds,
      ...[...blocked]
        .filter(([key]) => key.startsWith(`${channelId}:`))
        .map(([key, reason]) => ({ itemId: key.slice(channelId.length + 1), reason, position: null })),
    ];
    store.setHolds(
      channelId,
      holds.map((hold) => ({ itemId: hold.itemId, reason: hold.reason, position: hold.position })),
    );
    for (const hold of holds) note(channelId, hold.itemId, hold.reason);
  }

  async function startRun(
    channelId: string,
    item: SchedulerItem,
    row: { rootPath: string; mainBranch: string; models: ProjectModels },
    planOf: PlanLookup,
    items: Map<string, SchedulerItem>,
  ): Promise<void> {
    const itemId = String(item.id);
    const task = await git(
      deps.git.openTask({
        root: row.rootPath,
        mainBranch: row.mainBranch,
        projectId: channelId,
        itemId,
        title: item.title,
      }),
    ).catch((error: unknown) => {
      blocked.set(
        keyOf(channelId, itemId),
        sourceText("error.projects.needsYou", {
          reason: sourceText("error.projects.runNotStarted", { reason: describe(error) }),
        }),
      );
      return null;
    });
    if (task === null) return;
    const run: ProjectRunRow = {
      runId: newId(),
      channelId,
      itemId,
      agentId: item.assigneeAgentId ?? "",
      threadTaskId: null,
      round: 1,
      difficulty: planOf.get(itemId)?.difficulty ?? "medium",
      worktreePath: task.path,
      branch: task.branch,
      baseSha: task.baseSha,
      headSha: null,
      state: "opening",
      error: null,
      landedSha: null,
      added: 0,
      removed: 0,
      startedAt: now(),
      endedAt: null,
      testStatus: null,
      testLog: null,
      reviewNote: null,
      tokensJson: null,
      costUsd: null,
      reviewThreadId: null,
      reviewAgentId: null,
    };
    try {
      store.saveRun(run);
    } catch (error) {
      if (/UNIQUE constraint/.test(describe(error))) return;
      throw error;
    }
    const previous = store.latestRun(channelId, itemId);
    await openWork(run, items, row.rootPath, row.models, planOf, previous === null ? null : RESTART_NOTE);
  }

  function tick(channelId: string): Promise<void> {
    if (disposed) return Promise.resolve();
    return enqueue(channelId, () => tickNow(channelId));
  }

  async function onWorkTurn(taskId: string, outcome: string): Promise<void> {
    const run = store.runByThread(taskId);
    if (run?.state !== "running" || testRuns.has(run.runId)) return;
    if (outcome === "interrupted") {
      if (!disposed) waitWith(run, sourceText("error.projects.runStopped"));
      return;
    }
    const row = store.get(run.channelId);
    if (!row) return;
    if (outcome !== "completed") {
      waitWith(run, sourceText("error.projects.runTurnEnded", { outcome }));
      return;
    }
    await finishWork(run, itemsOf(run.channelId), row);
  }

  async function onReviewTurn(run: ProjectRunRow, taskId: string, outcome: string): Promise<void> {
    if (run.state !== "review") return;
    const row = store.get(run.channelId);
    if (!row) return;
    if (outcome !== "completed") {
      waitWith(run, sourceText("error.projects.runReviewEnded", { outcome }));
      return;
    }
    const answer = agent.lastAnswer(run.reviewAgentId ?? run.agentId, taskId) ?? "";
    let report: ReviewReport;
    try {
      report = parseReview(answer);
    } catch (error) {
      const attempts = reviewAttempts.get(taskId) ?? 0;
      if (attempts === 0 && typeof run.reviewAgentId === "string") {
        reviewAttempts.set(taskId, 1);
        await agent.send({
          agentId: run.reviewAgentId ?? run.agentId,
          taskId,
          itemId: run.itemId,
          text: reviewRetryPrompt(describe(error)),
        });
        return;
      }
      reviewAttempts.delete(taskId);
      waitWith(run, describe(error));
      return;
    }
    reviewAttempts.delete(taskId);
    const snapshot = await git(deps.git.status(taskOf(run, row.rootPath)));
    if (snapshot.dirty || snapshot.headSha !== run.headSha) {
      waitWith(run, sourceText("error.projects.runCopyChanged"));
      return;
    }
    run.reviewNote = JSON.stringify(report);
    if (report.verdict === "pass") {
      run.state = "waiting";
      save(run);
      note(run.channelId, run.itemId, sourceText("error.projects.runReady"));
      return;
    }
    const unmet = report.criteria
      .filter((criterion) => !criterion.met)
      .map((criterion) => `- ${criterion.text}: ${criterion.evidence}`);
    save(run);
    await reworkOrWait(
      run,
      [`Review failed. ${report.summary}`, ...unmet].join("\n"),
      itemsOf(run.channelId),
      row.rootPath,
      row.models,
      store.planOf(run.channelId),
    );
  }

  async function onPlanTurn(thread: ProjectPlanThread, taskId: string, outcome: string): Promise<void> {
    if (outcome !== "completed") {
      store.deletePlanThread(thread.channelId, thread.goalId);
      failPlan(thread.channelId, thread.goalId, sourceText("error.projects.planEnded", { outcome }));
      return;
    }
    const reply = agent.lastAnswer(thread.agentId, taskId) ?? "";
    const facts = store.channelFacts().get(thread.channelId);
    let tasks: PlannedTask[];
    try {
      tasks = offLead(parsePlan(reply, facts?.agentIds ?? []), facts?.leadAgentId ?? null, facts?.agentIds ?? []);
    } catch (error) {
      const message = describe(error);
      if (thread.attempt === 0) {
        store.setPlanThread({ ...thread, attempt: 1 });
        await agent.send({ agentId: thread.agentId, taskId, itemId: thread.goalId, text: planRetryPrompt(message) });
        return;
      }
      store.deletePlanThread(thread.channelId, thread.goalId);
      failPlan(thread.channelId, thread.goalId, sourceText("error.projects.planNotSaved", { reason: message }));
      return;
    }
    const ids = new Map<string, string>();
    try {
      store.transaction(() => {
        store.deletePlanThread(thread.channelId, thread.goalId);
        for (const task of tasks) ids.set(task.id, board.createTask(thread.channelId, thread.goalId, task));
        for (const task of tasks)
          store.setPlan(
            thread.channelId,
            ids.get(task.id) ?? task.id,
            task.difficulty,
            task.files,
            task.dependsOn.map((dependency) => ids.get(dependency) ?? dependency),
          );
      });
    } catch (error) {
      store.deletePlanThread(thread.channelId, thread.goalId);
      failPlan(thread.channelId, thread.goalId, sourceText("error.projects.planNotSaved", { reason: describe(error) }));
      return;
    }
    store.clearPlanFailure(thread.channelId, thread.goalId);
    note(thread.channelId, thread.goalId, sourceText("error.projects.planSaved", { count: tasks.length }));
    board.planned(thread.channelId, [...ids.values()]);
  }

  function onTurnEnd(event: SchedulerTurnEnd): void {
    if (disposed) return;
    const review = store.runByReviewThread(event.taskId);
    const plan = store.planThreadByTask(event.taskId);
    const work = review ? null : store.runByThread(event.taskId);
    const channelId = review?.channelId ?? plan?.channelId ?? work?.channelId;
    if (!channelId) return;
    void enqueue(channelId, async () => {
      try {
        if (review) await onReviewTurn(review, event.taskId, event.outcome);
        else if (plan) await onPlanTurn(plan, event.taskId, event.outcome);
        else await onWorkTurn(event.taskId, event.outcome);
      } catch (error) {
        const failed = review ?? work;
        if (failed && (isHoldState(failed.state) || failed.state === "review")) waitWith(failed, describe(error));
        report(error);
      }
      await tickNow(channelId);
    }).catch(report);
  }

  const unsubscribe = agent.onTurnEnd(onTurnEnd);

  async function stopThreads(run: ProjectRunRow): Promise<void> {
    const threads: Array<[string | null | undefined, string | null | undefined]> = [
      [run.agentId, run.threadTaskId],
      [run.reviewAgentId, run.reviewThreadId],
    ];
    for (const [agentId, taskId] of threads) {
      if (typeof taskId !== "string" || typeof agentId !== "string" || !agent.threadExists(agentId, taskId)) continue;
      try {
        await agent.stop(agentId, taskId);
      } catch (error) {
        report(error);
      }
    }
  }

  function route(channelId: string, itemId: string): void {
    blocked.delete(keyOf(channelId, itemId));
    const item = itemsOf(channelId).get(itemId);
    const next = item?.goal ? plan(channelId, itemId) : tick(channelId);
    next.catch(report);
  }

  function plan(channelId: string, goalId: string, message = ""): Promise<void> {
    return enqueue(channelId, async () => {
      try {
        const row = store.get(channelId);
        const facts = store.channelFacts().get(channelId);
        const goal = itemsOf(channelId).get(goalId);
        if (!row || !facts || !goal?.goal) return;
        const existing = store.planThreadsOf(channelId).find((thread) => thread.goalId === goalId);
        if (existing && agent.threadExists(existing.agentId, existing.threadTaskId)) return;
        const leadAgentId = facts.leadAgentId ?? facts.agentIds[0];
        if (!leadAgentId) {
          note(channelId, goalId, sourceText("error.projects.planNoBot"));
          return;
        }
        const folder = deps.scratchFolder(channelId);
        if (folder === row.rootPath || isInside(row.rootPath, folder))
          throw new Error(sourceText("error.projects.planFolderInside"));
        const taskId = await agent.openThread({
          agentId: leadAgentId,
          projectChannelId: channelId,
          itemId: goalId,
          title: `Plan: ${goal.title}`,
          text: planPrompt({
            goalTitle: goal.title,
            goalDescription: goal.description,
            members: facts.agentIds.map((id) => ({ agentId: id, name: agent.name(id) })),
            projectPath: row.rootPath,
            rules: deps.channelRules(channelId),
            doneWhen: row.doneWhen,
            message,
            documents: deps.documents(channelId, goalId),
          }),
          workspacePath: folder,
          blockedFolders: [row.rootPath, deps.documentsFolder(channelId)],
          model: null,
        });
        store.clearPlanFailure(channelId, goalId);
        store.setPlanThread({ channelId, goalId, agentId: leadAgentId, threadTaskId: taskId, attempt: 0 });
      } catch (error) {
        failPlan(
          channelId,
          goalId,
          sourceText("error.projects.needsYou", {
            reason: sourceText("error.projects.planNotStarted", { reason: describe(error) }),
          }),
        );
      }
    });
  }

  const scheduler = {
    tick,
    route,
    plan,

    replan(channelId: string, goalId: string, message: string): Promise<void> {
      store.clearPlanFailure(channelId, goalId);
      return plan(channelId, goalId, message);
    },

    resume(run: ProjectRunRow, reason: string): Promise<void> {
      cancelTests(run.runId);
      return enqueue(run.channelId, async () => {
        const fresh = store.runById(run.runId);
        if (fresh?.state !== "waiting" && fresh?.state !== "running")
          throw new Error(sourceText("error.projects.runNotResumable"));
        const row = store.get(fresh.channelId);
        if (!row) return;
        const items = itemsOf(fresh.channelId);
        const planOf = store.planOf(fresh.channelId);
        const rules = deps.channelRules(fresh.channelId);
        const documents = deps.documents(fresh.channelId, fresh.itemId);
        let text = reason.trim() === "" ? continuePrompt(rules, documents) : resumePrompt(reason, rules, documents);
        if (conflictFilesOf(fresh.error) !== null) {
          const merged = await git(
            deps.git.mergeMain(taskOf(fresh, row.rootPath), { root: row.rootPath, mainBranch: row.mainBranch }),
          ).then(
            (value) => ({ value }),
            (error: unknown) => ({ error }),
          );
          if ("error" in merged) {
            fresh.state = "waiting";
            save(fresh);
            note(
              fresh.channelId,
              fresh.itemId,
              sourceText("error.projects.needsYou", { reason: describe(merged.error) }),
            );
            return;
          }
          if (merged.value.status === "conflict") {
            deps.journal?.(Number(fresh.itemId), "conflict", merged.value.files.join(", "));
            text = conflictPrompt(merged.value.files, reason, rules, documents);
          }
        }
        text = `${await personEdits(fresh, row.rootPath)}${text}`;
        fresh.error = null;
        if (fresh.threadTaskId === null || !agent.threadExists(fresh.agentId, fresh.threadTaskId)) {
          await openWork(fresh, items, row.rootPath, row.models, planOf, text);
          return;
        }
        fresh.state = "running";
        fresh.error = null;
        fresh.endedAt = null;
        save(fresh);
        try {
          await agent.send({ agentId: fresh.agentId, taskId: fresh.threadTaskId, itemId: fresh.itemId, text });
        } catch (error) {
          waitWith(fresh, describe(error));
          throw error;
        }
      });
    },

    stop(runId: string): Promise<void> {
      cancelTests(runId);
      const run = store.runById(runId);
      if (!run) return Promise.resolve();
      return enqueue(run.channelId, async () => {
        const fresh = store.runById(runId);
        if (!fresh || !isOpenState(fresh.state)) return;
        await stopThreads(fresh);
        waitWith(fresh, sourceText("error.projects.runStopped"));
        await tickNow(fresh.channelId);
      });
    },

    stopItem(channelId: string, itemId: string): Promise<void> {
      const latest = store.latestRun(channelId, itemId);
      if (!latest || !isHoldState(latest.state)) return Promise.resolve();
      return enqueue(channelId, async () => {
        const fresh = store.runById(latest.runId);
        if (!fresh || !isHoldState(fresh.state)) return;
        await dropRun(fresh, sourceText("error.projects.runItemRemoved"));
        await tickNow(channelId);
      });
    },

    async recover(): Promise<void> {
      const channels = new Set<string>();
      for (const run of store.openRuns()) {
        channels.add(run.channelId);
        await enqueue(run.channelId, async () => {
          const fresh = store.runById(run.runId);
          const row = store.get(run.channelId);
          if (!fresh || !row) return;
          const items = itemsOf(run.channelId);
          const planOf = store.planOf(run.channelId);
          try {
            if (fresh.state === "review") {
              if (
                typeof fresh.reviewThreadId === "string" &&
                typeof fresh.reviewAgentId === "string" &&
                agent.threadExists(fresh.reviewAgentId, fresh.reviewThreadId)
              )
                await agent.send({
                  agentId: fresh.reviewAgentId,
                  taskId: fresh.reviewThreadId,
                  itemId: fresh.itemId,
                  text: reviewText(fresh, items),
                });
              else await startReview(fresh, items, row.rootPath);
              return;
            }
            if (fresh.headSha !== null && fresh.testStatus === null && row.testCommand !== null) {
              const live = await git(deps.git.status(taskOf(fresh, row.rootPath)));
              if (!live.dirty && live.headSha === fresh.headSha) {
                startTests(fresh, row.testCommand, fresh.headSha);
                return;
              }
            }
            if (fresh.threadTaskId === null || !agent.threadExists(fresh.agentId, fresh.threadTaskId)) {
              await openWork(fresh, items, row.rootPath, row.models, planOf, null);
              return;
            }
            fresh.state = "running";
            save(fresh);
            await agent.send({
              agentId: fresh.agentId,
              taskId: fresh.threadTaskId,
              itemId: fresh.itemId,
              text: continuePrompt(deps.channelRules(fresh.channelId), deps.documents(fresh.channelId, fresh.itemId)),
            });
          } catch (error) {
            waitWith(fresh, describe(error));
          }
        });
      }
      for (const channelId of channels) await tick(channelId);
    },
    stalledRuns(channelId: string): ProjectRunRow[] {
      return store
        .runsInState(channelId, ["waiting"])
        .filter((run) => run.error !== null && stalled.get(run.runId) === run.error);
    },
    stopTask(channelId: string, itemId: string): Promise<void> {
      const latest = store.latestRun(channelId, itemId);
      return latest === null ? Promise.resolve() : scheduler.stop(latest.runId);
    },
    resumeTask(channelId: string, itemId: string): Promise<void> {
      const latest = store.latestRun(channelId, itemId);
      if (latest === null || latest.state === "dropped") {
        route(channelId, itemId);
        return Promise.resolve();
      }
      if (latest.state === "waiting" && latest.headSha !== null && latest.error === null)
        return Promise.reject(new Error(sourceText("error.projects.runResumeRefused")));
      if (latest.state !== "waiting") return Promise.reject(new Error(sourceText("error.projects.runNotResumable")));
      return scheduler.resume(latest, "");
    },
    stopChannel(channelId: string): Promise<void> {
      return enqueue(channelId, async () => {
        for (const run of store.runsInState(channelId, ALL_STATES)) {
          const fresh = store.runById(run.runId);
          if (!fresh || !isOpenState(fresh.state)) continue;
          try {
            await dropRun(fresh, sourceText("error.projects.runStopped"));
          } catch (error) {
            report(error);
          }
        }
      });
    },
    dispose(): void {
      disposed = true;
      for (const runId of [...testRuns.keys()]) cancelTests(runId);
      unsubscribe();
    },
  };
  return scheduler;
}

export type ProjectScheduler = ReturnType<typeof createProjectScheduler>;
