import type { RoutineCalendar, RoutineCalendarWorkflow } from "@brewbot/contracts/ipc";
import type { DashboardUpcomingRun } from "@brewbot/ui/features/dashboard/DashboardOverview";
import { createEffect, createSignal, untrack } from "solid-js";
import { desktopScheduleSource } from "../schedule/schedule-port";

const SPAN_MS = 7 * 86_400_000;
const REFRESH_MS = 5 * 60_000;
const SHOWN_RUNS = 5;

export function upcomingRuns(
  calendar: RoutineCalendar,
  workflows: readonly RoutineCalendarWorkflow[],
  now: number,
): DashboardUpcomingRun[] {
  const active = new Map(calendar.routines.filter((routine) => routine.active).map(({ id, name }) => [id, name]));
  const runs = [
    ...calendar.runs.flatMap((run) => {
      const name = active.get(run.routineId);
      return name !== undefined && run.status === "scheduled" ? [{ id: run.id, name, at: run.at }] : [];
    }),
    ...workflows.flatMap(({ workflowId, nodeId, name, runs: times }) =>
      times.map((at) => ({ id: `${workflowId}:${nodeId}@${at}`, name, at })),
    ),
  ];
  return runs
    .filter((run) => Date.parse(run.at) > now)
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
    .slice(0, SHOWN_RUNS);
}

const lastRuns = new Map<string, DashboardUpcomingRun[]>();

export function createUpcomingRuns(serverId: () => string): () => DashboardUpcomingRun[] | null {
  const [runs, setRuns] = createSignal<DashboardUpcomingRun[] | null>(lastRuns.get(untrack(serverId)) ?? null);
  createEffect(serverId, (server) => {
    const source = desktopScheduleSource(() => true);
    let disposed = false;
    let request = 0;
    const load = async () => {
      const current = ++request;
      const now = Date.now();
      const range = { from: new Date(now).toISOString(), to: new Date(now + SPAN_MS).toISOString() };
      const [calendar, workflows] = await Promise.all([
        source.calendar(range, server).catch(() => null),
        source.workflows(range, server).catch(() => []),
      ]);
      if (!calendar || disposed || current !== request) return;
      const next = upcomingRuns(calendar, workflows, now);
      lastRuns.set(server, next);
      setRuns(next);
    };
    void load();
    const stop = source.onStale(server, () => void load());
    const timer = window.setInterval(() => void load(), REFRESH_MS);
    return () => {
      disposed = true;
      stop();
      window.clearInterval(timer);
    };
  });
  return runs;
}
