import {
  PROJECT_CELL_LIMIT,
  PROJECT_NEED_LIMIT,
  PROJECT_PLAN_ITEM_LIMIT,
  type ProjectActivity,
  type ProjectAgentLoad,
  type ProjectCell,
  type ProjectNeed,
  type ProjectOverview,
  type ProjectPlanItem,
  type ProjectTaskColumn,
  type ProjectTaskProgress,
  type ProjectTaskStep,
  slpcAwaitsApproval,
} from "@brewbot/contracts/ipc";
import { isDynamicRecord, isNumber } from "@brewbot/contracts/runtime-values";
import { sourceText } from "@brewbot/i18n/source";
import type { ProjectRow, ProjectRunRow, ProjectStore } from "./project-store";

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
const HOURS = 24;
const DAYS = 14;

const dayStep = (base: Date, offset: number): Date => {
  const day = new Date(base);
  day.setHours(0, 0, 0, 0);
  day.setDate(day.getDate() + offset);
  return day;
};

function hourBounds(now: Date): number[] {
  const start = new Date(now);
  start.setMinutes(0, 0, 0);
  const first = start.getTime() - (HOURS - 1) * HOUR_MS;
  return Array.from({ length: HOURS + 1 }, (_, index) => first + index * HOUR_MS);
}

function dayBounds(now: Date): number[] {
  return Array.from({ length: DAYS + 1 }, (_, index) => dayStep(now, index - (DAYS - 1)).getTime());
}

function bucketCounts(times: readonly number[], bounds: readonly number[]): number[] {
  const counts = Array.from({ length: bounds.length - 1 }, () => 0);
  for (const time of times) {
    for (let index = 0; index + 1 < bounds.length; index++) {
      if (time >= (bounds[index] ?? Infinity) && time < (bounds[index + 1] ?? 0)) {
        counts[index] = (counts[index] ?? 0) + 1;
        break;
      }
    }
  }
  return counts;
}

export function criteriaOf(json: string | undefined): { met: number; total: number } | null {
  if (json === undefined) return null;
  try {
    const report = JSON.parse(json);
    if (isDynamicRecord(report) && isNumber(report.met) && Array.isArray(report.rows))
      return { met: report.met, total: report.rows.length };
    return null;
  } catch {
    return null;
  }
}

const OPEN_STEPS = ["opening", "running", "review"];

export interface ProjectLoad {
  tasks: ProjectTaskProgress[];
  running: number;
  needsYou: number;
  agents: ProjectAgentLoad[];
  needs: ProjectNeed[];
  planItems: ProjectPlanItem[];
}

function parseJson(json: string): ReturnType<typeof JSON.parse> | null {
  try {
    return JSON.parse(json);
  } catch {
    return null;
  }
}

function tokensOf(json: string | null): number | null {
  if (json === null) return null;
  const parsed = parseJson(json);
  if (!isDynamicRecord(parsed)) return null;
  const numbers = Object.values(parsed).filter(isNumber);
  return numbers.length === 0 ? null : numbers.reduce((sum, value) => sum + value, 0);
}

function botLeft(run: ProjectRunRow | undefined): boolean {
  return run?.state === "dropped" && run.error === sourceText("error.projects.runBotLeft");
}

function stepOf(
  item: { readonly state: string; readonly approvedAt: string | null },
  run: ProjectRunRow | undefined,
  hold: boolean,
): ProjectTaskStep {
  if (run?.state === "landed" || item.state === "Closed") return "done";
  if (run === undefined || run.state === "dropped") {
    if (item.approvedAt === null) return "notApproved";
    if (botLeft(run)) return "blocked";
    return hold ? "blocked" : "queued";
  }
  if (run.state === "opening") return "starting";
  if (run.state === "running") return "working";
  if (run.state === "review") return "inReview";
  if (run.state === "waiting") {
    if (run.error === null && run.headSha !== null) return "ready";
    if (run.error === sourceText("error.projects.runStopped")) return "stopped";
  }
  return "blocked";
}

export function projectLoad(store: ProjectStore, channelId: string, members: readonly string[]): ProjectLoad {
  const holds = new Map(store.holdsOf(channelId).map((hold) => [hold.itemId, hold]));
  const runs = new Map(store.latestRunsOf(channelId).map((run) => [run.itemId, run]));
  const tasks: ProjectTaskProgress[] = [];
  const needs: ProjectNeed[] = [];
  const planItems: ProjectPlanItem[] = [];
  const owner = new Map<number, string | null>();
  for (const item of store.factoryItems()) {
    if (item.channelId !== channelId || item.goal) continue;
    const key = String(item.id);
    const run = runs.get(key);
    const hold = holds.get(key);
    const column: ProjectTaskColumn =
      run?.state === "landed" || item.state === "Closed"
        ? "done"
        : run?.state === "waiting" || botLeft(run)
          ? "needsYou"
          : run !== undefined && OPEN_STEPS.includes(run.state)
            ? "doing"
            : "todo";
    const task: ProjectTaskProgress = {
      itemId: item.id,
      column,
      step: stepOf(item, run, hold !== undefined),
      reason: run === undefined ? (hold?.reason ?? null) : run.error,
      position: run === undefined ? (hold?.position ?? null) : null,
      round: run?.round ?? 0,
      added: run?.headSha ? run.added : null,
      removed: run?.headSha ? run.removed : null,
      reviewable: run?.state === "waiting" && run.headSha !== null,
      tokens: tokensOf(run?.tokensJson ?? null),
      costUsd: run?.costUsd ?? null,
    };
    tasks.push(task);
    const agentId = run?.agentId ?? item.assigneeAgentId;
    owner.set(item.id, agentId);
    if (task.column === "needsYou") {
      const { step, reason, reviewable } = task;
      needs.push({ itemId: item.id, title: item.title, agentId, step, reason, reviewable });
    }
    if (slpcAwaitsApproval(item)) planItems.push({ itemId: item.id, title: item.title, updatedAt: item.updatedAt });
  }
  const agents = members.map((agentId) => ({ agentId, running: 0, needsYou: 0 }));
  for (const task of tasks) {
    const agentId = owner.get(task.itemId);
    const load = agents.find((agent) => agent.agentId === agentId);
    if (load === undefined) continue;
    if (task.column === "doing") load.running += 1;
    if (task.column === "needsYou") load.needsYou += 1;
  }
  return {
    tasks,
    running: tasks.filter((task) => task.column === "doing").length,
    needsYou: tasks.filter((task) => task.column === "needsYou").length,
    agents,
    needs,
    planItems,
  };
}

export function projectOverviews(store: ProjectStore, projects: readonly ProjectRow[], now: Date): ProjectOverview[] {
  const dayStart = dayStep(now, 0).toISOString();
  const facts = store.channelFacts();
  const commits = store.commitTotals(dayStart);
  const work = store.workCounts(dayStart);
  const titles = store.activeTitles();
  const reports = store.latestReports();
  return projects.map((project) => {
    const channel = facts.get(project.channelId);
    const counted = work.get(project.channelId);
    const totals = commits.get(project.channelId);
    const load = projectLoad(store, project.channelId, channel?.agentIds ?? []);
    return {
      channelId: project.channelId,
      agentIds: channel?.agentIds ?? [],
      leadAgentId: channel?.leadAgentId ?? null,
      running: load.running,
      needsYou: load.needsYou,
      agents: load.agents,
      needs: load.needs.slice(0, PROJECT_NEED_LIMIT),
      planItems: load.planItems.slice(0, PROJECT_PLAN_ITEM_LIMIT),
      planTotal: load.planItems.length,
      doing: titles.get(project.channelId) ?? null,
      commitsToday: totals ? totals.today : null,
      doneToday: counted && counted.items > 0 ? counted.doneToday : null,
      criteria: criteriaOf(reports.get(project.rootPath)),
    };
  });
}

export function projectActivity(store: ProjectStore, project: ProjectRow, now: Date): ProjectActivity {
  const { channelId } = project;
  const load = projectLoad(store, channelId, store.channelFacts().get(channelId)?.agentIds ?? []);
  const nowMs = now.getTime();
  const dayEdges = dayBounds(now);
  const hourEdges = hourBounds(now);
  const times = store
    .commitTimes(channelId, new Date(dayEdges[0] ?? nowMs).toISOString())
    .map((at) => Date.parse(at))
    .filter((time) => Number.isFinite(time));
  const cells: ProjectCell[] = [
    ...store.commitCells(channelId, PROJECT_CELL_LIMIT),
    ...store.runCells(channelId, PROJECT_CELL_LIMIT),
  ].flatMap((cell) => {
    const itemId = Number(cell.itemId);
    if (!Number.isSafeInteger(itemId)) return [];
    return [
      {
        id: cell.id,
        kind: cell.kind,
        agentId: cell.agentId,
        itemId,
        itemTitle: cell.itemTitle ?? String(itemId),
        at: cell.at,
        sha: cell.sha,
        subject: cell.subject,
        added: cell.added,
        removed: cell.removed,
      },
    ];
  });
  cells.sort((left, right) => Date.parse(right.at) - Date.parse(left.at));
  const plan = [...store.planOf(channelId)].flatMap(([key, entry]) => {
    const itemId = Number(key);
    if (!Number.isSafeInteger(itemId)) return [];
    const dependsOn = entry.dependsOn.map(Number).filter(Number.isSafeInteger);
    return [{ itemId, difficulty: entry.difficulty, files: entry.files, dependsOn }];
  });
  const planFailures = [...store.planFailuresOf(channelId)].flatMap(([key, reason]) => {
    const goalId = Number(key);
    return Number.isSafeInteger(goalId) ? [{ goalId, reason }] : [];
  });
  return {
    channelId,
    tasks: load.tasks,
    plan,
    planFailures,
    running: load.running,
    threadLimit: project.threadLimit,
    commits24h: times.filter((time) => time >= nowMs - DAY_MS).length,
    doneToday: store.workCounts(dayStep(now, 0).toISOString()).get(channelId)?.doneToday ?? 0,
    hourly: bucketCounts(times, hourEdges),
    daily: bucketCounts(times, dayEdges),
    cells: cells.slice(0, PROJECT_CELL_LIMIT),
  };
}
