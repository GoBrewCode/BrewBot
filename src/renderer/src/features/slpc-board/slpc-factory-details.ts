import type { SlpcItemDetail, SlpcListItem } from "@brewbot/contracts/ipc";
import type { SidebarAgentState } from "@brewbot/ui/features/sidebar/sidebar-types";
import type { FactoryBotStatus, FactoryBotStatuses } from "@brewbot/ui/features/slpc-board/slpc-factory";
import { createEffect, createSignal, onCleanup } from "solid-js";
import type { SlpcBoardHost } from "./slpc-board-port";

const DETAIL_LIMIT = 40;
const CLOCK_MS = 30_000;

export function createFactoryClock(): () => number {
  const [now, setNow] = createSignal(Date.now());
  const timer = window.setInterval(() => setNow(Date.now()), CLOCK_MS);
  onCleanup(() => window.clearInterval(timer));
  return now;
}

export function factoryDetailTargets(items: readonly SlpcListItem[]): readonly SlpcListItem[] {
  return items
    .filter((item) => item.state !== "Removed")
    .toSorted((left, right) => Date.parse(right.updatedAt) - Date.parse(left.updatedAt))
    .slice(0, DETAIL_LIMIT);
}

function signatureOf(items: readonly SlpcListItem[]): string {
  return items.map((item) => `${item.id}@${item.updatedAt}`).join(",");
}

function idsOf(signature: string): readonly number[] {
  if (signature === "") return [];
  return signature.split(",").map((entry) => Number(entry.slice(0, entry.indexOf("@"))));
}

export function createSlpcFactoryDetails(host: () => SlpcBoardHost, items: () => readonly SlpcListItem[] | null) {
  const [details, setDetails] = createSignal<ReadonlyMap<number, SlpcItemDetail>>(new Map());
  let run = 0;
  let disposed = false;
  onCleanup(() => {
    disposed = true;
  });
  createEffect(
    () => {
      const current = items();
      return current === null ? null : signatureOf(factoryDetailTargets(current));
    },
    (signature) => {
      if (signature === null) return;
      const ids = idsOf(signature);
      const mine = ++run;
      void Promise.all(
        ids.map((id) =>
          host()
            .item(id)
            .catch(() => null),
        ),
      ).then((loaded) => {
        if (disposed || mine !== run) return;
        const next = new Map<number, SlpcItemDetail>();
        for (const detail of loaded) if (detail !== null) next.set(detail.item.id, detail);
        setDetails(next);
      });
    },
  );
  return details;
}

function factoryBotStatus(state: SidebarAgentState | undefined): FactoryBotStatus {
  switch (state?.kind) {
    case "working":
      return "working";
    case "waiting":
      return "waiting";
    case "limited":
      return "limited";
    default:
      return "idle";
  }
}

export function factoryBotStatuses(states: Readonly<Record<string, SidebarAgentState>>): FactoryBotStatuses {
  const statuses: Record<string, FactoryBotStatus> = {};
  for (const [agentId, state] of Object.entries(states)) statuses[agentId] = factoryBotStatus(state);
  return statuses;
}
