import {
  SLPC_FACTORY_LIMITS,
  type SlpcConcurrency,
  type SlpcFactoryActivity,
  type SlpcFactoryAgent,
  type SlpcFactoryColumn,
  type SlpcFactoryConcurrency,
  type SlpcFactoryInput,
  type SlpcFactoryPoint,
  type SlpcFactoryRun,
  type SlpcFactoryRunPage,
  type SlpcFactoryRunsInput,
  type SlpcFactorySeries,
  type SlpcFactorySeriesInput,
  type SlpcFactorySummary,
  type SlpcFactoryUsage,
  slpcFactoryColumnOf,
  slpcFactoryRunStateOf,
} from "@brewbot/contracts/ipc";
import type { SlpcGroupPort } from "./slpc-group-port";
import { reviewOfItem } from "./slpc-review";
import { SLPC_PAGE_SIZE, type SlpcActivity, type SlpcWorkItem } from "./slpc-schema";
import { type SlpcStore, SlpcStoreError } from "./slpc-store";

const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;
const OPEN_TASK_STATES: ReadonlySet<string> = new Set(["queued", "running", "waiting"]);

export type FactoryGroup = Pick<SlpcGroupPort, "group" | "task" | "interruptedTask" | "turns">;

export type SlpcTurnUsage = (
  agentId: string,
  turnId: string,
  since: string,
) => { tokens: number; costUsd: number | null } | null;

export interface SlpcFactoryReaderOptions {
  readonly store: SlpcStore;
  readonly now: () => string;
  readonly group: FactoryGroup | null;
  readonly usage: SlpcTurnUsage | null;
  /** The live running count, limit and queue of a channel; null when the board cannot answer. */
  readonly concurrency?: ((channelId: string) => SlpcConcurrency) | null;
}

interface ItemTimes {
  readonly firstActive: string | null;
  readonly lastActive: string | null;
  readonly closed: string | null;
}

export class SlpcFactoryReader {
  readonly #options: SlpcFactoryReaderOptions;

  constructor(options: SlpcFactoryReaderOptions) {
    this.#options = options;
  }

  summary(input: SlpcFactoryInput): SlpcFactorySummary {
    const { store, group } = this.#options;
    const { channelId } = input;
    const now = this.#options.now();
    const nowMs = Date.parse(now);
    const dayStart = input.dayStart ?? new Date(nowMs - DAY_MS).toISOString();
    const items = store.factoryItems(channelId).map((item) => this.#withInterrupted(item));
    const times = itemTimes(store.factoryHistory(channelId));
    const titles = new Map(items.map((item) => [item.id, item.title]));
    const columns: Record<SlpcFactoryColumn, number> = { todo: 0, doing: 0, checking: 0, needsYou: 0, done: 0 };
    for (const item of items) {
      const column = slpcFactoryColumnOf(item);
      if (column !== null) columns[column] += 1;
    }
    const active = items.filter((item) => item.state === "Active" && !item.goal);
    const runtimeMs = active.reduce(
      (total, item) => total + elapsed(times.get(item.id)?.lastActive ?? item.createdAt, nowMs),
      0,
    );
    const doneToday = items.filter((item) => {
      const closed = times.get(item.id)?.closed;
      return item.state === "Closed" && closed != null && closed >= dayStart;
    }).length;
    const info = group?.group(channelId) ?? null;
    const roles = new Map(store.roles(channelId).map((entry) => [entry.agentId, entry.role]));
    const memberIds = info ? info.members.map((member) => member.agentId) : [...roles.keys()];
    const names = new Map(info?.members.map((member) => [member.agentId, member.name]) ?? []);
    const agents = memberIds.map((agentId): SlpcFactoryAgent => {
      const mine = active
        .filter((item) => item.assigneeAgentId === agentId)
        .sort((left, right) =>
          (times.get(right.id)?.lastActive ?? "").localeCompare(times.get(left.id)?.lastActive ?? ""),
        );
      const current = mine[0] ?? null;
      const name = names.get(agentId) ?? agentId;
      const [last] = store.factoryActivity(channelId, 1, name);
      return {
        agentId,
        name,
        role: roles.get(agentId) ?? null,
        lead: info?.leadAgentId === agentId,
        activeItemIds: mine.map((item) => item.id),
        currentItemId: current?.id ?? null,
        activeSince: current === null ? null : (times.get(current.id)?.lastActive ?? null),
        lastActivity: last === undefined ? null : factoryActivity(last, titles),
      };
    });
    return {
      channelId,
      generatedAt: now,
      agentCount: memberIds.length,
      agents,
      columns,
      doneToday,
      usage: this.#usage(channelId, items),
      runtimeMs,
      concurrency: this.#concurrency(channelId, active),
      activity: store
        .factoryActivity(channelId, SLPC_FACTORY_LIMITS.activity)
        .map((entry) => factoryActivity(entry, titles)),
    };
  }

  series(input: SlpcFactorySeriesInput): SlpcFactorySeries {
    const size = input.bucket === "hour" ? HOUR_MS : DAY_MS;
    const offset = (input.utcOffsetMinutes ?? 0) * 60_000;
    const from = Date.parse(input.from);
    const to = Date.parse(input.to);
    if (!(to > from)) throw new SlpcStoreError("error.slpc.invalid", "to must be after from.");
    const first = Math.floor((from + offset) / size) * size - offset;
    const count = Math.ceil((to - first) / size);
    if (count > SLPC_FACTORY_LIMITS.points)
      throw new SlpcStoreError("error.slpc.invalid", `A series has at most ${SLPC_FACTORY_LIMITS.points} points.`);
    const points: SlpcFactoryPoint[] = Array.from({ length: count }, (_, index) => ({
      start: new Date(first + index * size).toISOString(),
      created: 0,
      done: 0,
    }));
    const slot = (time: string): SlpcFactoryPoint | undefined => {
      const at = Date.parse(time);
      if (at < from || at >= to) return undefined;
      return points[Math.floor((at - first) / size)];
    };
    const { store } = this.#options;
    for (const item of store.factoryItems(input.channelId)) {
      if (item.goal) continue;
      const point = slot(item.createdAt);
      if (point) point.created += 1;
    }
    for (const move of store.factoryHistory(input.channelId)) {
      if (move.event !== "state_changed" || move.newState !== "Closed") continue;
      const point = slot(move.createdAt);
      if (point) point.done += 1;
    }
    return { bucket: input.bucket, points };
  }

  runs(input: SlpcFactoryRunsInput): SlpcFactoryRunPage {
    const { store } = this.#options;
    const page = input.page ?? 1;
    const nowMs = Date.parse(this.#options.now());
    const history = store.factoryHistory(input.channelId);
    const times = itemTimes(history);
    const byItem = new Map<number, SlpcActivity[]>();
    for (const entry of history) byItem.set(entry.workItemId, [...(byItem.get(entry.workItemId) ?? []), entry]);
    const runs = store
      .factoryItems(input.channelId)
      .filter((item) => !item.goal)
      .map((item) => runOf(item, times.get(item.id), byItem.get(item.id) ?? [], nowMs))
      .filter(
        (run) =>
          (input.state === undefined || run.state === input.state) &&
          (input.agentId === undefined || run.agentId === input.agentId) &&
          (input.since === undefined || run.startedAt >= input.since),
      )
      .sort((left, right) => right.startedAt.localeCompare(left.startedAt) || right.itemId - left.itemId);
    const start = (page - 1) * SLPC_PAGE_SIZE;
    return { items: runs.slice(start, start + SLPC_PAGE_SIZE), total: runs.length, page };
  }

  #withInterrupted(item: SlpcWorkItem): SlpcWorkItem {
    const { group } = this.#options;
    const { channelId, rootTaskId, state } = item;
    if (!group || channelId === null || rootTaskId === null || state === "Closed") return item;
    const taskId = group.interruptedTask(channelId, rootTaskId);
    return taskId === null ? item : { ...item, interruptedTaskId: taskId };
  }

  #concurrency(channelId: string, active: readonly SlpcWorkItem[]): SlpcFactoryConcurrency {
    const live = this.#options.concurrency?.(channelId);
    if (live) return { running: live.running, limit: live.limit, queue: live.queue };
    return { running: this.#running(channelId, active), limit: null };
  }

  #running(channelId: string, active: readonly SlpcWorkItem[]): number {
    const { group } = this.#options;
    if (!group) return active.filter((item) => item.assigneeAgentId !== null).length;
    return active.filter((item) => {
      if (item.rootTaskId === null) return false;
      const task = group.task(channelId, item.rootTaskId);
      return task !== null && OPEN_TASK_STATES.has(task.state);
    }).length;
  }

  #usage(channelId: string, items: readonly SlpcWorkItem[]): SlpcFactoryUsage {
    const { group, usage } = this.#options;
    const taskIds = items.flatMap((item) => [item.rootTaskId, item.qcTaskId]).filter((id): id is string => id !== null);
    if (!group || !usage || taskIds.length === 0) return { tokens: 0, costUsd: 0 };
    const since = items.reduce(
      (earliest, item) => (item.createdAt < earliest ? item.createdAt : earliest),
      items[0]?.createdAt ?? "",
    );
    let tokens = 0;
    let costUsd: number | null = 0;
    for (const turn of group.turns(channelId, taskIds)) {
      const totals = usage(turn.agentId, turn.turnId, since);
      if (totals === null) continue;
      tokens += totals.tokens;
      costUsd = costUsd === null || totals.costUsd === null ? null : costUsd + totals.costUsd;
    }
    return { tokens, costUsd };
  }
}

function elapsed(since: string, nowMs: number): number {
  return Math.max(0, nowMs - Date.parse(since));
}

function itemTimes(moves: readonly SlpcActivity[]): Map<number, ItemTimes> {
  const times = new Map<number, ItemTimes>();
  for (const move of moves) {
    if (move.event !== "state_changed") continue;
    const known = times.get(move.workItemId) ?? { firstActive: null, lastActive: null, closed: null };
    times.set(move.workItemId, {
      firstActive: known.firstActive ?? (move.newState === "Active" ? move.createdAt : null),
      lastActive: move.newState === "Active" ? move.createdAt : known.lastActive,
      closed: move.newState === "Closed" ? move.createdAt : known.closed,
    });
  }
  return times;
}

function factoryActivity(entry: SlpcActivity, titles: ReadonlyMap<number, string>): SlpcFactoryActivity {
  return {
    itemId: entry.workItemId,
    itemTitle: titles.get(entry.workItemId) ?? "",
    actor: entry.actor,
    event: entry.event,
    oldState: entry.oldState,
    newState: entry.newState,
    detail: entry.detail.slice(0, SLPC_FACTORY_LIMITS.detail),
    createdAt: entry.createdAt,
  };
}

function runOf(
  item: SlpcWorkItem,
  times: ItemTimes | undefined,
  activity: readonly SlpcActivity[],
  nowMs: number,
): SlpcFactoryRun {
  const review = reviewOfItem(item, activity);
  const startedAt = times?.firstActive ?? item.approvedAt ?? item.createdAt;
  const finishedAt = item.state === "Closed" ? (times?.closed ?? item.updatedAt) : null;
  return {
    itemId: item.id,
    title: item.title,
    type: item.type,
    agentId: item.assigneeAgentId,
    state: slpcFactoryRunStateOf(item),
    itemState: item.state,
    startedAt,
    finishedAt,
    runtimeMs: elapsed(startedAt, finishedAt === null ? nowMs : Date.parse(finishedAt)),
    review: review === undefined ? null : { stage: review.stage, round: review.round },
  };
}
