import type { SlpcChange, SlpcItemDetail, SlpcListItem } from "@brewbot/contracts/ipc";
import { HistorySection } from "@brewbot/ui/features/factory/harness/HistorySection";
import {
  type HistoryItemLog,
  type HistoryUsageDay,
  type HistoryUsageTotal,
  historyEvents,
  usageByDay,
} from "@brewbot/ui/features/factory/harness/harness-history-model";
import { currentText } from "@brewbot/ui/text";
import { createSignal, onCleanup, onSettled } from "solid-js";
import { useAgents } from "../../agents/agents-context";
import { desktopSlpcBoardHost } from "../../slpc-board/slpc-board-port";
import { projectItems } from "./harness-project-data";

export interface HistorySectionHostProps {
  serverId: string;
  project: { channelId: string; name: string };
  onOpenTask: (itemId: number) => void;
}

const USAGE_DAYS = 14;
const DETAIL_BATCH = 8;

export function HistorySectionHost(props: HistorySectionHostProps) {
  const { errorMessage, t } = currentText();
  const { agentList } = useAgents();
  const slpc = desktopSlpcBoardHost(props.serverId);
  const channelId = props.project.channelId;
  const [logs, setLogs] = createSignal<HistoryItemLog[]>([]);
  const [tasks, setTasks] = createSignal<SlpcListItem[]>([]);
  const [usage, setUsage] = createSignal<HistoryUsageDay[]>([]);
  const [loading, setLoading] = createSignal(true);
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal<string | undefined>();
  let alive = true;
  let request = 0;

  async function details(items: readonly SlpcListItem[]): Promise<SlpcItemDetail[]> {
    const found: SlpcItemDetail[] = [];
    for (let start = 0; start < items.length; start += DETAIL_BATCH) {
      const batch = items.slice(start, start + DETAIL_BATCH);
      const rows = await Promise.all(batch.map((item) => slpc.item(item.id)));
      for (const row of rows) if (row !== null) found.push(row);
    }
    return found;
  }

  async function usageSince(): Promise<HistoryUsageTotal[]> {
    return Promise.all(
      Array.from({ length: USAGE_DAYS }, async (_, index) => {
        const summary = await slpc.factory({ channelId, dayStart: startOf(index) });
        return { tokens: summary.usage.tokens, costUsd: summary.usage.costUsd };
      }),
    );
  }

  async function load(): Promise<void> {
    const mine = ++request;
    try {
      const items = await projectItems(slpc, channelId);
      const [found, totals] = await Promise.all([details(items), usageSince()]);
      if (!alive || mine !== request) return;
      const titles = new Map(items.map((item) => [item.id, item.title] as const));
      setTasks(items);
      setLogs(
        found.map((detail) => ({
          itemId: detail.item.id,
          title: titles.get(detail.item.id) ?? detail.item.title,
          activity: detail.activity,
          interventions: detail.interventions,
        })),
      );
      setUsage(usageByDay(totals.map((total, index) => ({ start: startOf(index), total }))));
      setError(undefined);
    } catch (cause) {
      if (alive && mine === request) setError(errorMessage(cause, t("factoryHistory.error")));
    } finally {
      if (alive && mine === request) setLoading(false);
    }
  }

  async function write(change: SlpcChange): Promise<void> {
    setBusy(true);
    setError(undefined);
    try {
      await slpc.apply(change);
    } catch (cause) {
      setError(errorMessage(cause, t("factoryHistory.error")));
    } finally {
      if (alive) setBusy(false);
      void load();
    }
  }

  onSettled(() => void load());
  const stopChanged = slpc.onChanged(() => void load());
  onCleanup(() => {
    alive = false;
    stopChanged();
  });

  return (
    <HistorySection
      events={historyEvents(logs())}
      bots={agentList().map((agent) => ({ id: agent.id, name: agent.name }))}
      tasks={tasks().map((item) => ({ itemId: item.id, title: item.title }))}
      usage={usage()}
      loading={loading()}
      error={error()}
      busy={busy()}
      onRetry={() => void load()}
      onWriteIntervention={(change) => void write(change)}
      onOpenTask={props.onOpenTask}
    />
  );
}

function startOf(index: number): string {
  const day = new Date();
  day.setHours(0, 0, 0, 0);
  day.setDate(day.getDate() - index);
  return day.toISOString();
}
