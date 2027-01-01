import type { AgentTask, AgentTasksSnapshot, SlpcListItem } from "@brewbot/contracts/ipc";

/** Where one SLPC item stands for the runs table. */
export type RunState = "running" | "queued" | "done" | "failed";

export const RUN_STATES: readonly RunState[] = ["running", "queued", "done", "failed"];

export const RUN_STATE_KEY: Record<RunState, import("@brewbot/i18n").AppTextKey> = {
  running: "slpcBoard.metrics.state.running",
  queued: "slpcBoard.metrics.state.queued",
  done: "slpcBoard.metrics.state.done",
  failed: "slpcBoard.metrics.state.failed",
};

export interface FactoryRun {
  itemId: number;
  title: string;
  botId: string | null;
  botName: string | null;
  state: RunState;
  /** ISO timestamp the run started: item creation, or the approval that started the work. */
  startedAt: string;
  finishedAt: string | null;
}

/** One SLPC item is one run: its board state decides the run state (R-MET-03). */
export function runOf(item: SlpcListItem, botName: (agentId: string) => string | null): FactoryRun {
  const startedAt = item.approvedAt ?? item.createdAt;
  const state: RunState =
    item.taskOutcome === "failed" || item.taskOutcome === "cancelled"
      ? "failed"
      : item.state === "Closed"
        ? "done"
        : item.state === "New" && item.approvedAt === null
          ? "queued"
          : "running";
  return {
    itemId: item.id,
    title: item.title,
    botId: item.assigneeAgentId,
    botName: item.assigneeAgentId === null ? null : botName(item.assigneeAgentId),
    state,
    startedAt,
    finishedAt: item.state === "Closed" ? item.updatedAt : null,
  };
}

export interface RunsFilter {
  botId: string | null;
  state: RunState | null;
  /** Only runs started on or after this ISO day start. */
  since: string | null;
}

export const EMPTY_RUNS_FILTER: RunsFilter = { botId: null, state: null, since: null };

/** Filter the runs by bot, state and start time; null means "any" (R-MET-03). */
export function filterRuns(runs: readonly FactoryRun[], filter: RunsFilter): readonly FactoryRun[] {
  return runs.filter(
    (run) =>
      (filter.botId === null || run.botId === filter.botId) &&
      (filter.state === null || run.state === filter.state) &&
      (filter.since === null || run.startedAt >= filter.since),
  );
}

/** Bots with at least one running SLPC item right now (R-MET-01). */
export function busyBots(
  items: readonly SlpcListItem[],
  agents: readonly { id: string; name: string }[],
): readonly { id: string; name: string }[] {
  const running = new Set(items.filter((item) => item.state === "Active").map((item) => item.assigneeAgentId));
  return agents.filter((agent) => running.has(agent.id));
}

export interface DayCount {
  day: string;
  created: number;
  finished: number;
}

/** Created/finished per day from item timestamps, ascending, last `days` days (R-MET-02). */
export function createdFinishedSeries(items: readonly SlpcListItem[], days: number): readonly DayCount[] {
  const counts = new Map<string, { created: number; finished: number }>();
  const key = (iso: string) => iso.slice(0, 10);
  const touch = (day: string): { created: number; finished: number } => {
    const known = counts.get(day);
    if (known) return known;
    const fresh = { created: 0, finished: 0 };
    counts.set(day, fresh);
    return fresh;
  };
  for (const item of items) {
    touch(key(item.createdAt)).created += 1;
    if (item.state === "Closed") touch(key(item.updatedAt)).finished += 1;
  }
  const today = new Date();
  const rows: DayCount[] = [];
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const day = new Date(today);
    day.setUTCDate(day.getUTCDate() - offset);
    const name = day.toISOString().slice(0, 10);
    const count = counts.get(name) ?? { created: 0, finished: 0 };
    rows.push({ day: name, created: count.created, finished: count.finished });
  }
  return rows;
}

/** A bot's live agent tasks: the running ones are its current runs. */
export function runningTaskCount(tasks: readonly AgentTask[]): number {
  return tasks.filter((task) => task.state === "running").length;
}

/**
 * How many threads the factory's bots can run at the same time: the sum of each bot's own task
 * limit from its live task snapshot. 0 when no bot has limit data yet, so the line stays hidden.
 */
export function concurrentLimit(botSnapshots: Readonly<Record<string, AgentTasksSnapshot | undefined>>): number {
  return Object.values(botSnapshots).reduce((sum, snapshot) => sum + Math.max(0, snapshot?.limit ?? 0), 0);
}
