import type { DatabaseSync } from "node:sqlite";
import {
  type ProjectMode,
  type ProjectModels,
  SLPC_PRIORITIES,
  SLPC_SEVERITIES,
  SLPC_STATES,
  SLPC_TASK_OUTCOMES,
  SLPC_TYPES,
  type SlpcWorkItem,
} from "@brewbot/contracts/ipc";
import type { DynamicRecord } from "@brewbot/contracts/runtime-values";
import {
  checkedColumn,
  databaseRow,
  databaseRows,
  optionalNumberColumn,
  optionalStringColumn,
  requiredNumberColumn,
  requiredStringColumn,
} from "../database/database-rows";
import { withTransaction } from "../database/sqlite-transaction";

export interface ProjectRow {
  channelId: string;
  rootPath: string;
  mainBranch: string;
  mode: ProjectMode;
  testCommand: string | null;
  doneWhen: string | null;
  threadLimit: number;
  models: ProjectModels;
  createdAt: string;
  updatedAt: string;
}

export type ProjectSettings = Pick<
  ProjectRow,
  "mainBranch" | "mode" | "testCommand" | "doneWhen" | "threadLimit" | "models"
>;

export type ProjectRunState = "opening" | "running" | "review" | "waiting" | "landed" | "failed" | "dropped";

export interface ProjectRunRow {
  runId: string;
  channelId: string;
  itemId: string;
  agentId: string;
  threadTaskId: string | null;
  round: number;
  difficulty: "light" | "medium" | "heavy";
  worktreePath: string;
  branch: string;
  baseSha: string;
  headSha: string | null;
  state: ProjectRunState;
  error: string | null;
  landedSha: string | null;
  added: number;
  removed: number;
  startedAt: string;
  endedAt: string | null;
  testStatus?: "passed" | "failed" | "timeout" | "unavailable" | null;
  testLog?: string | null;
  reviewNote?: string | null;
  tokensJson?: string | null;
  costUsd?: number | null;
  reviewThreadId?: string | null;
  reviewAgentId?: string | null;
}

export interface ProjectPlanThread {
  channelId: string;
  goalId: string;
  agentId: string;
  threadTaskId: string;
  attempt: number;
}

export interface ProjectHold {
  itemId: string;
  reason: string;
  position: number | null;
}

export interface ProjectCommitRow {
  sha: string;
  channelId: string;
  runId: string | null;
  itemId: string;
  agentId: string;
  subject: string;
  added: number;
  removed: number;
  committedAt: string;
}

export interface ChannelFacts {
  agentIds: string[];
  leadAgentId: string | null;
}

export interface CellRow {
  kind: "commit" | "running" | "open" | "error";
  id: string;
  itemId: string;
  itemTitle: string | null;
  agentId: string;
  at: string;
  sha: string | null;
  subject: string | null;
  added: number;
  removed: number;
}

const ITEM_COLUMNS = `id, type, title, description, acceptance_criteria, state, priority, severity, parent_id,
  assignee_agent_id, assignee_label, worktree_path, worktree_branch, spec_path, channel_id, root_task_id,
  approved_at, approved_by, goal, task_outcome, qc_task_id, created_at, updated_at`;

function optionalChecked<T extends string>(row: DynamicRecord, key: string, values: readonly T[]): T | null {
  return optionalStringColumn(row, key) === null ? null : checkedColumn(row, key, values);
}

function workItemRow(row: DynamicRecord): SlpcWorkItem {
  return {
    id: requiredNumberColumn(row, "id"),
    type: checkedColumn(row, "type", SLPC_TYPES),
    title: requiredStringColumn(row, "title"),
    description: requiredStringColumn(row, "description"),
    acceptanceCriteria: requiredStringColumn(row, "acceptance_criteria"),
    state: checkedColumn(row, "state", SLPC_STATES),
    priority: checkedColumn(row, "priority", SLPC_PRIORITIES),
    severity: optionalChecked(row, "severity", SLPC_SEVERITIES),
    parentId: optionalNumberColumn(row, "parent_id"),
    assigneeAgentId: optionalStringColumn(row, "assignee_agent_id"),
    assigneeLabel: optionalStringColumn(row, "assignee_label"),
    worktreePath: optionalStringColumn(row, "worktree_path"),
    worktreeBranch: optionalStringColumn(row, "worktree_branch"),
    specPath: optionalStringColumn(row, "spec_path"),
    channelId: optionalStringColumn(row, "channel_id"),
    rootTaskId: optionalStringColumn(row, "root_task_id"),
    approvedAt: optionalStringColumn(row, "approved_at"),
    approvedBy: optionalStringColumn(row, "approved_by"),
    goal: requiredNumberColumn(row, "goal") === 1,
    taskOutcome: optionalChecked(row, "task_outcome", SLPC_TASK_OUTCOMES),
    qcTaskId: optionalStringColumn(row, "qc_task_id"),
    createdAt: requiredStringColumn(row, "created_at"),
    updatedAt: requiredStringColumn(row, "updated_at"),
  };
}

const MODES = ["simple", "slpc"] as const;
const DIFFICULTIES = ["light", "medium", "heavy"] as const;
const TEST_STATUSES = ["passed", "failed", "timeout", "unavailable"] as const;
const RUN_STATES = ["opening", "running", "review", "waiting", "landed", "failed", "dropped"] as const;

function projectRow(row: DynamicRecord): ProjectRow {
  return {
    channelId: requiredStringColumn(row, "channel_id"),
    rootPath: requiredStringColumn(row, "root_path"),
    mainBranch: requiredStringColumn(row, "main_branch"),
    mode: checkedColumn(row, "mode", MODES),
    testCommand: typeof row.test_command === "string" ? row.test_command : null,
    doneWhen: typeof row.done_when === "string" ? row.done_when : null,
    threadLimit: requiredNumberColumn(row, "thread_limit"),
    models: {
      light: typeof row.model_light === "string" ? row.model_light : null,
      medium: typeof row.model_medium === "string" ? row.model_medium : null,
      heavy: typeof row.model_heavy === "string" ? row.model_heavy : null,
    },
    createdAt: requiredStringColumn(row, "created_at"),
    updatedAt: requiredStringColumn(row, "updated_at"),
  };
}

export class ProjectStore {
  readonly #db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.#db = db;
  }

  get(channelId: string): ProjectRow | null {
    const row = databaseRow(this.#db.prepare("SELECT * FROM projects WHERE channel_id = ?").get(channelId));
    return row ? projectRow(row) : null;
  }

  byRoot(rootPath: string): ProjectRow | null {
    const row = databaseRow(this.#db.prepare("SELECT * FROM projects WHERE root_path = ?").get(rootPath));
    return row ? projectRow(row) : null;
  }

  list(): ProjectRow[] {
    return databaseRows(this.#db.prepare("SELECT * FROM projects ORDER BY created_at, channel_id").all()).map(
      projectRow,
    );
  }

  insert(row: ProjectRow): void {
    this.#db
      .prepare(
        `INSERT INTO projects (channel_id, root_path, main_branch, mode, test_command, done_when, thread_limit,
           model_light, model_medium, model_heavy, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        row.channelId,
        row.rootPath,
        row.mainBranch,
        row.mode,
        row.testCommand,
        row.doneWhen,
        row.threadLimit,
        row.models.light,
        row.models.medium,
        row.models.heavy,
        row.createdAt,
        row.updatedAt,
      );
  }

  update(channelId: string, settings: ProjectSettings, updatedAt: string, rootPath: string | null = null): void {
    this.#db
      .prepare(
        `UPDATE projects SET root_path = COALESCE(?, root_path), main_branch = ?, mode = ?, test_command = ?,
           done_when = ?, thread_limit = ?, model_light = ?, model_medium = ?, model_heavy = ?, updated_at = ?
         WHERE channel_id = ?`,
      )
      .run(
        rootPath,
        settings.mainBranch,
        settings.mode,
        settings.testCommand,
        settings.doneWhen,
        settings.threadLimit,
        settings.models.light,
        settings.models.medium,
        settings.models.heavy,
        updatedAt,
        channelId,
      );
  }

  saveRun(run: ProjectRunRow): void {
    this.#db
      .prepare(
        `INSERT INTO project_runs (run_id, channel_id, item_id, agent_id, thread_task_id, round, difficulty,
           worktree_path, branch, base_sha, head_sha, state, error, landed_sha, added, removed, started_at, ended_at,
           test_status, test_log, review_note, tokens_json, cost_usd, review_thread_id, review_agent_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        run.runId,
        run.channelId,
        run.itemId,
        run.agentId,
        run.threadTaskId,
        run.round,
        run.difficulty,
        run.worktreePath,
        run.branch,
        run.baseSha,
        run.headSha,
        run.state,
        run.error,
        run.landedSha,
        run.added,
        run.removed,
        run.startedAt,
        run.endedAt,
        run.testStatus ?? null,
        run.testLog ?? null,
        run.reviewNote ?? null,
        run.tokensJson ?? null,
        run.costUsd ?? null,
        run.reviewThreadId ?? null,
        run.reviewAgentId ?? null,
      );
  }

  updateRun(run: ProjectRunRow): void {
    this.#db
      .prepare(
        `UPDATE project_runs SET thread_task_id = ?, round = ?, base_sha = ?, state = ?, head_sha = ?, error = ?,
           landed_sha = ?, added = ?, removed = ?, ended_at = ?, test_status = ?, test_log = ?, review_note = ?,
           tokens_json = ?, cost_usd = ?, review_thread_id = ?, review_agent_id = ?
         WHERE run_id = ?`,
      )
      .run(
        run.threadTaskId,
        run.round,
        run.baseSha,
        run.state,
        run.headSha,
        run.error,
        run.landedSha,
        run.added,
        run.removed,
        run.endedAt,
        run.testStatus ?? null,
        run.testLog ?? null,
        run.reviewNote ?? null,
        run.tokensJson ?? null,
        run.costUsd ?? null,
        run.reviewThreadId ?? null,
        run.reviewAgentId ?? null,
        run.runId,
      );
  }

  openRuns(): ProjectRunRow[] {
    return databaseRows(
      this.#db
        .prepare(
          "SELECT * FROM project_runs WHERE state IN ('opening', 'running', 'review') ORDER BY started_at, run_id",
        )
        .all(),
    ).map(runRow);
  }

  runsInState(channelId: string, states: readonly ProjectRunState[]): ProjectRunRow[] {
    const marks = states.map(() => "?").join(", ");
    return databaseRows(
      this.#db
        .prepare(`SELECT * FROM project_runs WHERE channel_id = ? AND state IN (${marks}) ORDER BY started_at, run_id`)
        .all(channelId, ...states),
    ).map(runRow);
  }

  runByThread(threadTaskId: string): ProjectRunRow | null {
    const row = databaseRow(
      this.#db
        .prepare("SELECT * FROM project_runs WHERE thread_task_id = ? ORDER BY started_at DESC LIMIT 1")
        .get(threadTaskId),
    );
    return row ? runRow(row) : null;
  }

  transaction<T>(work: () => T): T {
    return withTransaction(this.#db, work);
  }

  latestRunsOf(channelId: string): ProjectRunRow[] {
    return databaseRows(
      this.#db
        .prepare(
          `SELECT r.* FROM project_runs r
           WHERE r.channel_id = ?
             AND r.started_at = (SELECT MAX(started_at) FROM project_runs WHERE channel_id = r.channel_id AND item_id = r.item_id)
           GROUP BY r.channel_id, r.item_id`,
        )
        .all(channelId),
    ).map(runRow);
  }

  runByReviewThread(threadTaskId: string): ProjectRunRow | null {
    const row = databaseRow(
      this.#db
        .prepare("SELECT * FROM project_runs WHERE review_thread_id = ? ORDER BY started_at DESC LIMIT 1")
        .get(threadTaskId),
    );
    return row ? runRow(row) : null;
  }

  setPlanThread(row: ProjectPlanThread): void {
    this.#db
      .prepare(
        `INSERT OR REPLACE INTO project_plan_threads (channel_id, goal_id, agent_id, thread_task_id, attempt)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .run(row.channelId, row.goalId, row.agentId, row.threadTaskId, row.attempt);
  }

  deletePlanThread(channelId: string, goalId: string): void {
    this.#db.prepare("DELETE FROM project_plan_threads WHERE channel_id = ? AND goal_id = ?").run(channelId, goalId);
  }

  planThreadByTask(threadTaskId: string): ProjectPlanThread | null {
    const row = databaseRow(
      this.#db.prepare("SELECT * FROM project_plan_threads WHERE thread_task_id = ?").get(threadTaskId),
    );
    return row ? planThreadRow(row) : null;
  }

  setPlanFailure(channelId: string, goalId: string, reason: string): void {
    this.#db
      .prepare("INSERT OR REPLACE INTO project_plan_failures (channel_id, goal_id, reason) VALUES (?, ?, ?)")
      .run(channelId, goalId, reason.slice(0, 1000));
  }

  clearPlanFailure(channelId: string, goalId: string): void {
    this.#db.prepare("DELETE FROM project_plan_failures WHERE channel_id = ? AND goal_id = ?").run(channelId, goalId);
  }

  unassignedTaskCounts(): Array<{ channelId: string; taskCount: number }> {
    return databaseRows(
      this.#db
        .prepare(
          `SELECT channel_id, COUNT(*) AS task_count FROM slpc_work_items
           WHERE channel_id IS NOT NULL AND state <> 'Removed'
             AND channel_id NOT IN (SELECT channel_id FROM projects)
           GROUP BY channel_id ORDER BY channel_id`,
        )
        .all(),
    ).map((row) => ({
      channelId: requiredStringColumn(row, "channel_id"),
      taskCount: requiredNumberColumn(row, "task_count"),
    }));
  }

  unapproveTasks(channelId: string): void {
    this.#db
      .prepare(
        `UPDATE slpc_work_items SET approved_at = NULL, approved_by = NULL
         WHERE channel_id = ? AND goal = 0 AND approved_at IS NOT NULL`,
      )
      .run(channelId);
  }

  returnUnstarted(channelId: string, approver: string): void {
    this.#db
      .prepare(
        `UPDATE slpc_work_items SET approved_at = NULL, approved_by = NULL
         WHERE channel_id = ? AND goal = 0 AND approved_by = ? AND state NOT IN ('Closed', 'Removed', 'Resolved')
           AND NOT EXISTS (
             SELECT 1 FROM project_runs AS r
             WHERE r.channel_id = slpc_work_items.channel_id AND r.item_id = CAST(slpc_work_items.id AS TEXT)
           )`,
      )
      .run(channelId, approver);
  }

  planFailuresOf(channelId: string): Map<string, string> {
    return new Map(
      databaseRows(
        this.#db.prepare("SELECT goal_id, reason FROM project_plan_failures WHERE channel_id = ?").all(channelId),
      ).map((row) => [requiredStringColumn(row, "goal_id"), requiredStringColumn(row, "reason")]),
    );
  }

  planThreadsOf(channelId: string): ProjectPlanThread[] {
    return databaseRows(
      this.#db.prepare("SELECT * FROM project_plan_threads WHERE channel_id = ? ORDER BY goal_id").all(channelId),
    ).map(planThreadRow);
  }

  setHolds(channelId: string, holds: readonly ProjectHold[]): void {
    withTransaction(this.#db, () => {
      this.#db.prepare("DELETE FROM project_task_holds WHERE channel_id = ?").run(channelId);
      const insert = this.#db.prepare(
        "INSERT INTO project_task_holds (channel_id, item_id, reason, position) VALUES (?, ?, ?, ?)",
      );
      for (const hold of holds) insert.run(channelId, hold.itemId, hold.reason, hold.position);
    });
  }

  holdsOf(channelId: string): ProjectHold[] {
    return databaseRows(
      this.#db.prepare("SELECT item_id, reason, position FROM project_task_holds WHERE channel_id = ?").all(channelId),
    ).map((row) => ({
      itemId: requiredStringColumn(row, "item_id"),
      reason: requiredStringColumn(row, "reason"),
      position: typeof row.position === "number" ? row.position : null,
    }));
  }

  runById(runId: string): ProjectRunRow | null {
    const row = databaseRow(this.#db.prepare("SELECT * FROM project_runs WHERE run_id = ?").get(runId));
    return row ? runRow(row) : null;
  }

  setPlan(
    channelId: string,
    itemId: string,
    difficulty: ProjectRunRow["difficulty"],
    files: readonly string[],
    dependsOn: readonly string[],
  ): void {
    withTransaction(this.#db, () => {
      this.#db
        .prepare("INSERT OR REPLACE INTO project_task_plan (channel_id, item_id, difficulty) VALUES (?, ?, ?)")
        .run(channelId, itemId, difficulty);
      this.#db.prepare("DELETE FROM project_task_files WHERE channel_id = ? AND item_id = ?").run(channelId, itemId);
      this.#db.prepare("DELETE FROM project_task_edges WHERE channel_id = ? AND item_id = ?").run(channelId, itemId);
      const file = this.#db.prepare("INSERT INTO project_task_files (channel_id, item_id, path) VALUES (?, ?, ?)");
      for (const path of files) file.run(channelId, itemId, path);
      const edge = this.#db.prepare(
        "INSERT INTO project_task_edges (channel_id, item_id, depends_on) VALUES (?, ?, ?)",
      );
      for (const dependency of dependsOn) edge.run(channelId, itemId, dependency);
    });
  }

  planOf(
    channelId: string,
  ): Map<string, { difficulty: ProjectRunRow["difficulty"]; files: string[]; dependsOn: string[] }> {
    const plan = new Map<string, { difficulty: ProjectRunRow["difficulty"]; files: string[]; dependsOn: string[] }>();
    const entry = (itemId: string) => {
      const existing = plan.get(itemId);
      if (existing) return existing;
      const created = { difficulty: "medium" as const, files: [], dependsOn: [] };
      plan.set(itemId, created);
      return created;
    };
    for (const row of databaseRows(
      this.#db.prepare("SELECT item_id, difficulty FROM project_task_plan WHERE channel_id = ?").all(channelId),
    ))
      entry(requiredStringColumn(row, "item_id")).difficulty = checkedColumn(row, "difficulty", DIFFICULTIES);
    for (const row of databaseRows(
      this.#db
        .prepare("SELECT item_id, path FROM project_task_files WHERE channel_id = ? ORDER BY path")
        .all(channelId),
    ))
      entry(requiredStringColumn(row, "item_id")).files.push(requiredStringColumn(row, "path"));
    for (const row of databaseRows(
      this.#db
        .prepare("SELECT item_id, depends_on FROM project_task_edges WHERE channel_id = ? ORDER BY depends_on")
        .all(channelId),
    ))
      entry(requiredStringColumn(row, "item_id")).dependsOn.push(requiredStringColumn(row, "depends_on"));
    return plan;
  }

  recordCommits(commits: readonly ProjectCommitRow[]): void {
    withTransaction(this.#db, () => {
      const insert = this.#db.prepare(
        `INSERT OR IGNORE INTO project_commits (sha, channel_id, run_id, item_id, agent_id, subject, added, removed, committed_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      for (const commit of commits)
        insert.run(
          commit.sha,
          commit.channelId,
          commit.runId,
          commit.itemId,
          commit.agentId,
          commit.subject,
          commit.added,
          commit.removed,
          commit.committedAt,
        );
    });
  }

  runsPage(channelId: string, limit: number, offset: number): ProjectRunRow[] {
    return databaseRows(
      this.#db
        .prepare(
          "SELECT * FROM project_runs WHERE channel_id = ? ORDER BY started_at DESC, run_id DESC LIMIT ? OFFSET ?",
        )
        .all(channelId, limit, offset),
    ).map(runRow);
  }

  commitsPage(channelId: string, limit: number, offset: number): ProjectCommitRow[] {
    return databaseRows(
      this.#db
        .prepare("SELECT * FROM project_commits WHERE channel_id = ? ORDER BY committed_at DESC, sha LIMIT ? OFFSET ?")
        .all(channelId, limit, offset),
    ).map(commitRow);
  }

  channelFacts(): Map<string, ChannelFacts> {
    const facts = new Map<string, ChannelFacts>();
    for (const row of databaseRows(
      this.#db
        .prepare(
          `SELECT p.channel_id, json_extract(c.channel_json, '$.leadAgentId') AS lead_agent_id,
             json_extract(m.value, '$.agentId') AS agent_id
           FROM projects AS p
           JOIN projection_channels AS c ON c.channel_id = p.channel_id
           LEFT JOIN json_each(c.channel_json, '$.members') AS m
           ORDER BY p.channel_id`,
        )
        .all(),
    )) {
      const channelId = requiredStringColumn(row, "channel_id");
      const entry = facts.get(channelId) ?? {
        agentIds: [],
        leadAgentId: typeof row.lead_agent_id === "string" ? row.lead_agent_id : null,
      };
      if (typeof row.agent_id === "string") entry.agentIds.push(row.agent_id);
      facts.set(channelId, entry);
    }
    return facts;
  }

  runningCounts(): Map<string, number> {
    return new Map(
      databaseRows(
        this.#db
          .prepare(
            "SELECT channel_id, COUNT(*) AS n FROM project_runs WHERE state IN ('opening', 'running') GROUP BY channel_id",
          )
          .all(),
      ).map((row) => [requiredStringColumn(row, "channel_id"), requiredNumberColumn(row, "n")]),
    );
  }

  commitTotals(dayStart: string): Map<string, { total: number; today: number }> {
    return new Map(
      databaseRows(
        this.#db
          .prepare(
            `SELECT channel_id, COUNT(*) AS total, SUM(julianday(committed_at) >= julianday(?)) AS today
             FROM project_commits GROUP BY channel_id`,
          )
          .all(dayStart),
      ).map((row) => [
        requiredStringColumn(row, "channel_id"),
        { total: requiredNumberColumn(row, "total"), today: requiredNumberColumn(row, "today") },
      ]),
    );
  }

  workCounts(dayStart: string): Map<string, { items: number; doneToday: number }> {
    return new Map(
      databaseRows(
        this.#db
          .prepare(
            `SELECT channel_id, COUNT(*) AS items,
               SUM(state = 'Closed' AND EXISTS (SELECT 1 FROM slpc_work_item_activity AS closed
                 WHERE closed.work_item_id = slpc_work_items.id AND closed.new_state = 'Closed'
                   AND julianday(closed.created_at) >= julianday(?))) AS done_today
             FROM slpc_work_items WHERE channel_id IS NOT NULL AND state <> 'Removed' GROUP BY channel_id`,
          )
          .all(dayStart),
      ).map((row) => [
        requiredStringColumn(row, "channel_id"),
        { items: requiredNumberColumn(row, "items"), doneToday: requiredNumberColumn(row, "done_today") },
      ]),
    );
  }

  activeTitles(): Map<string, string> {
    const titles = new Map<string, string>();
    for (const row of databaseRows(
      this.#db
        .prepare(
          "SELECT channel_id, title FROM slpc_work_items WHERE channel_id IS NOT NULL AND state = 'Active' ORDER BY updated_at DESC, id DESC",
        )
        .all(),
    )) {
      const channelId = requiredStringColumn(row, "channel_id");
      if (!titles.has(channelId)) titles.set(channelId, requiredStringColumn(row, "title"));
    }
    return titles;
  }

  latestReports(): Map<string, string> {
    return new Map(
      databaseRows(
        this.#db
          .prepare(
            `SELECT o.folder, o.report_json FROM openfactory_runs AS o
             JOIN (SELECT folder, MAX(run_id) AS run_id FROM openfactory_runs GROUP BY folder) AS latest
               ON latest.run_id = o.run_id`,
          )
          .all(),
      ).map((row) => [requiredStringColumn(row, "folder"), requiredStringColumn(row, "report_json")]),
    );
  }

  commitTimes(channelId: string, since: string): string[] {
    return databaseRows(
      this.#db
        .prepare(
          "SELECT committed_at FROM project_commits WHERE channel_id = ? AND julianday(committed_at) >= julianday(?)",
        )
        .all(channelId, since),
    ).map((row) => requiredStringColumn(row, "committed_at"));
  }

  commitCells(channelId: string, limit: number): CellRow[] {
    return databaseRows(
      this.#db
        .prepare(
          `SELECT c.sha, c.item_id, c.agent_id, c.subject, c.added, c.removed, c.committed_at, s.title
           FROM project_commits AS c LEFT JOIN slpc_work_items AS s ON s.id = CAST(c.item_id AS INTEGER)
           WHERE c.channel_id = ? ORDER BY julianday(c.committed_at) DESC, c.sha LIMIT ?`,
        )
        .all(channelId, limit),
    ).map(
      (row): CellRow => ({
        kind: "commit",
        id: `commit:${requiredStringColumn(row, "sha")}`,
        itemId: requiredStringColumn(row, "item_id"),
        itemTitle: typeof row.title === "string" ? row.title : null,
        agentId: requiredStringColumn(row, "agent_id"),
        at: requiredStringColumn(row, "committed_at"),
        sha: requiredStringColumn(row, "sha"),
        subject: requiredStringColumn(row, "subject"),
        added: requiredNumberColumn(row, "added"),
        removed: requiredNumberColumn(row, "removed"),
      }),
    );
  }

  runCells(channelId: string, limit: number): CellRow[] {
    return databaseRows(
      this.#db
        .prepare(
          `SELECT r.run_id, r.item_id, r.agent_id, r.state, r.added, r.removed, r.started_at, r.ended_at, s.title
           FROM project_runs AS r LEFT JOIN slpc_work_items AS s ON s.id = CAST(r.item_id AS INTEGER)
           WHERE r.channel_id = ? AND (
             (r.state IN ('opening', 'running', 'review', 'waiting')
               AND NOT EXISTS (SELECT 1 FROM project_commits AS c WHERE c.run_id = r.run_id))
             OR r.state = 'failed')
           ORDER BY julianday(r.started_at) DESC, r.run_id DESC LIMIT ?`,
        )
        .all(channelId, limit),
    ).map(
      (row): CellRow => ({
        kind: runCellKind(requiredStringColumn(row, "state")),
        id: `run:${requiredStringColumn(row, "run_id")}`,
        itemId: requiredStringColumn(row, "item_id"),
        itemTitle: typeof row.title === "string" ? row.title : null,
        agentId: requiredStringColumn(row, "agent_id"),
        at:
          requiredStringColumn(row, "state") === "failed" && typeof row.ended_at === "string"
            ? row.ended_at
            : requiredStringColumn(row, "started_at"),
        sha: null,
        subject: null,
        added: requiredNumberColumn(row, "added"),
        removed: requiredNumberColumn(row, "removed"),
      }),
    );
  }

  latestRun(channelId: string, itemId: string): ProjectRunRow | null {
    const row = databaseRow(
      this.#db
        .prepare(
          "SELECT * FROM project_runs WHERE channel_id = ? AND item_id = ? ORDER BY julianday(started_at) DESC, run_id DESC LIMIT 1",
        )
        .get(channelId, itemId),
    );
    return row ? runRow(row) : null;
  }

  workItem(channelId: string, itemId: number): { title: string; acceptanceCriteria: string } | null {
    const row = databaseRow(
      this.#db
        .prepare("SELECT title, acceptance_criteria FROM slpc_work_items WHERE channel_id = ? AND id = ?")
        .get(channelId, itemId),
    );
    return row
      ? {
          title: requiredStringColumn(row, "title"),
          acceptanceCriteria: requiredStringColumn(row, "acceptance_criteria"),
        }
      : null;
  }

  itemReviews(channelId: string, itemId: number): Array<{ actor: string; detail: string }> {
    return databaseRows(
      this.#db
        .prepare(
          `SELECT a.actor, a.detail FROM slpc_work_item_activity AS a
           JOIN slpc_work_items AS w ON w.id = a.work_item_id
           WHERE w.id = ? AND w.channel_id = ? AND a.event = 'review' ORDER BY a.id`,
        )
        .all(itemId, channelId),
    ).map((row) => ({ actor: requiredStringColumn(row, "actor"), detail: requiredStringColumn(row, "detail") }));
  }

  factoryItems(): SlpcWorkItem[] {
    return databaseRows(
      this.#db
        .prepare(
          `SELECT ${ITEM_COLUMNS} FROM slpc_work_items WHERE channel_id IS NOT NULL AND state <> 'Removed' ORDER BY id ASC`,
        )
        .all(),
    ).map(workItemRow);
  }

  waitingItems(): Map<string, Set<number>> {
    const items = new Map<string, Set<number>>();
    for (const row of databaseRows(
      this.#db
        .prepare(
          `SELECT r.channel_id, r.item_id FROM project_runs AS r
           WHERE r.state = 'waiting' AND r.run_id = (SELECT l.run_id FROM project_runs AS l
             WHERE l.channel_id = r.channel_id AND l.item_id = r.item_id
             ORDER BY julianday(l.started_at) DESC, l.run_id DESC LIMIT 1)`,
        )
        .all(),
    )) {
      const channelId = requiredStringColumn(row, "channel_id");
      const set = items.get(channelId) ?? new Set<number>();
      set.add(Number(requiredStringColumn(row, "item_id")));
      items.set(channelId, set);
    }
    return items;
  }
}

function runCellKind(state: string): CellRow["kind"] {
  if (state === "failed") return "error";
  return state === "review" || state === "waiting" ? "open" : "running";
}

function planThreadRow(row: DynamicRecord): ProjectPlanThread {
  return {
    channelId: requiredStringColumn(row, "channel_id"),
    goalId: requiredStringColumn(row, "goal_id"),
    agentId: requiredStringColumn(row, "agent_id"),
    threadTaskId: requiredStringColumn(row, "thread_task_id"),
    attempt: requiredNumberColumn(row, "attempt"),
  };
}

function runRow(row: DynamicRecord): ProjectRunRow {
  return {
    runId: requiredStringColumn(row, "run_id"),
    channelId: requiredStringColumn(row, "channel_id"),
    itemId: requiredStringColumn(row, "item_id"),
    agentId: requiredStringColumn(row, "agent_id"),
    threadTaskId: typeof row.thread_task_id === "string" ? row.thread_task_id : null,
    round: requiredNumberColumn(row, "round"),
    difficulty: checkedColumn(row, "difficulty", DIFFICULTIES),
    worktreePath: requiredStringColumn(row, "worktree_path"),
    branch: requiredStringColumn(row, "branch"),
    baseSha: requiredStringColumn(row, "base_sha"),
    headSha: typeof row.head_sha === "string" ? row.head_sha : null,
    state: checkedColumn(row, "state", RUN_STATES),
    error: typeof row.error === "string" ? row.error : null,
    landedSha: typeof row.landed_sha === "string" ? row.landed_sha : null,
    added: requiredNumberColumn(row, "added"),
    removed: requiredNumberColumn(row, "removed"),
    startedAt: requiredStringColumn(row, "started_at"),
    endedAt: typeof row.ended_at === "string" ? row.ended_at : null,
    testStatus: typeof row.test_status === "string" ? checkedColumn(row, "test_status", TEST_STATUSES) : null,
    testLog: typeof row.test_log === "string" ? row.test_log : null,
    reviewNote: typeof row.review_note === "string" ? row.review_note : null,
    tokensJson: typeof row.tokens_json === "string" ? row.tokens_json : null,
    costUsd: typeof row.cost_usd === "number" ? row.cost_usd : null,
    reviewThreadId: typeof row.review_thread_id === "string" ? row.review_thread_id : null,
    reviewAgentId: typeof row.review_agent_id === "string" ? row.review_agent_id : null,
  };
}

function commitRow(row: DynamicRecord): ProjectCommitRow {
  return {
    sha: requiredStringColumn(row, "sha"),
    channelId: requiredStringColumn(row, "channel_id"),
    runId: typeof row.run_id === "string" ? row.run_id : null,
    itemId: requiredStringColumn(row, "item_id"),
    agentId: requiredStringColumn(row, "agent_id"),
    subject: requiredStringColumn(row, "subject"),
    added: requiredNumberColumn(row, "added"),
    removed: requiredNumberColumn(row, "removed"),
    committedAt: requiredStringColumn(row, "committed_at"),
  };
}
