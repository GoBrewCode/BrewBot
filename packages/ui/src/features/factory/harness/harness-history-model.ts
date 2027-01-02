import type {
  SlpcActivity,
  SlpcIntervention,
  SlpcInterventionSource,
  SlpcInterventionType,
  SlpcState,
} from "@brewbot/contracts/ipc";
import { parseSlpcProjectEventDetail, type SlpcProjectEventTag } from "@brewbot/contracts/ipc";

export const HISTORY_KINDS = [
  "assigned",
  "stage",
  "review",
  "updated",
  "approved",
  "sentBack",
  "stopped",
  "resumed",
  "pushed",
  "conflict",
  "edited",
  "intervention",
] as const;
export type HistoryKind = (typeof HISTORY_KINDS)[number];

export const HISTORY_PAGE = 50;

export interface HistoryEvent {
  key: string;
  at: string;
  kind: HistoryKind;
  itemId: number;
  itemTitle: string;
  actor: string;
  detail: string;
  oldState: SlpcState | null;
  newState: SlpcState | null;
  interventionType: SlpcInterventionType | null;
  source: SlpcInterventionSource | null;
  impact: string;
}

export interface HistoryItemLog {
  itemId: number;
  title: string;
  activity: readonly SlpcActivity[];
  interventions: readonly SlpcIntervention[];
}

export interface HistoryFilter {
  bot: string;
  task: number | null;
  kind: HistoryKind | null;
}

export interface HistoryUsageTotal {
  tokens: number;
  costUsd: number | null;
}

export interface HistoryUsageDay {
  start: string;
  tokens: number | null;
  costUsd: number | null;
}

const KIND_OF_EVENT = {
  assigned: "assigned",
  state_changed: "stage",
  review: "review",
  updated: "updated",
  reqs_check: "updated",
} as const;

const KIND_OF_PROJECT_TAG = {
  approved: "approved",
  "sent back": "sentBack",
  stopped: "stopped",
  resumed: "resumed",
  pushed: "pushed",
  conflict: "conflict",
  edited: "edited",
} as const satisfies Record<SlpcProjectEventTag, HistoryKind>;

/** Interventions are read from their own table; their activity row repeats them and is skipped. */
export function historyEvents(logs: readonly HistoryItemLog[]): HistoryEvent[] {
  const events: HistoryEvent[] = [];
  for (const log of logs) {
    for (const entry of log.activity) {
      if (entry.event === "intervention") continue;
      const project = entry.event === "updated" ? parseSlpcProjectEventDetail(entry.detail) : null;
      events.push({
        key: `activity:${entry.id}`,
        at: entry.createdAt,
        kind: project === null ? KIND_OF_EVENT[entry.event] : KIND_OF_PROJECT_TAG[project.tag],
        itemId: log.itemId,
        itemTitle: log.title,
        actor: entry.actor,
        detail: project === null ? entry.detail : project.text,
        oldState: entry.oldState,
        newState: entry.newState,
        interventionType: null,
        source: null,
        impact: "",
      });
    }
    for (const entry of log.interventions) {
      events.push({
        key: `intervention:${entry.id}`,
        at: entry.createdAt,
        kind: "intervention",
        itemId: log.itemId,
        itemTitle: log.title,
        actor: entry.source,
        detail: entry.description,
        oldState: null,
        newState: null,
        interventionType: entry.type,
        source: entry.source,
        impact: entry.impact,
      });
    }
  }
  return events.sort((left, right) => Date.parse(right.at) - Date.parse(left.at) || (left.key < right.key ? 1 : -1));
}

export function filterHistory(events: readonly HistoryEvent[], filter: HistoryFilter): HistoryEvent[] {
  return events.filter(
    (event) =>
      (filter.bot === "" || event.actor === filter.bot) &&
      (filter.task === null || event.itemId === filter.task) &&
      (filter.kind === null || event.kind === filter.kind),
  );
}

export function dayKey(iso: string): string {
  const date = new Date(iso);
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

export interface HistoryDay {
  day: string;
  events: HistoryEvent[];
}

/** Groups events that are already newest first; the order of the groups and of their events is kept. */
export function groupByDay(events: readonly HistoryEvent[]): HistoryDay[] {
  const groups: HistoryDay[] = [];
  for (const event of events) {
    const day = dayKey(event.at);
    const last = groups[groups.length - 1];
    if (last && last.day === day) last.events.push(event);
    else groups.push({ day, events: [event] });
  }
  return groups;
}

export function pageOf<T>(items: readonly T[], shown: number): T[] {
  return items.slice(0, shown);
}

/**
 * Turns "usage since day start" totals into totals per day. `since` is newest day first and each total counts
 * every turn from its day start to now. A day is its total minus the total of the newer day; the newest day has none.
 */
export function usageByDay(since: readonly { start: string; total: HistoryUsageTotal | null }[]): HistoryUsageDay[] {
  return since.map(({ start, total }, index) => {
    const newer = index === 0 ? { total: { tokens: 0, costUsd: 0 } } : since[index - 1];
    const newerTotal = newer?.total ?? null;
    if (total === null || newerTotal === null) return { start, tokens: null, costUsd: null };
    const costUsd =
      total.costUsd === null || newerTotal.costUsd === null ? null : Math.max(0, total.costUsd - newerTotal.costUsd);
    return { start, tokens: Math.max(0, total.tokens - newerTotal.tokens), costUsd };
  });
}

export function stageOf(event: HistoryEvent): { from: SlpcState; to: SlpcState } | null {
  return event.oldState !== null && event.newState !== null ? { from: event.oldState, to: event.newState } : null;
}

export function interventionOf(
  event: HistoryEvent,
): { type: SlpcInterventionType; source: SlpcInterventionSource } | null {
  return event.interventionType !== null && event.source !== null
    ? { type: event.interventionType, source: event.source }
    : null;
}
