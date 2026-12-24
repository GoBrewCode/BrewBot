import type { SlpcListItem } from "@brewbot/contracts/ipc";
import { SLPC_PAGE_SIZE } from "@brewbot/ui/features/slpc-board/slpc-board-model";
import { createEffect, createSignal } from "solid-js";
import type { SlpcBoardHost } from "./slpc-board-port";

type ItemsHost = Pick<SlpcBoardHost, "items" | "onChanged">;

async function channelItems(host: ItemsHost, channelId: string): Promise<SlpcListItem[]> {
  const items: SlpcListItem[] = [];
  for (let page = 1; ; page += 1) {
    const next = await host.items({ filter: { channelId }, page });
    items.push(...next.items);
    if (next.items.length < SLPC_PAGE_SIZE || items.length >= next.total) return items;
  }
}

/** The work items of a channel by number. Empty while Harness is off or not reachable. */
export function createSlpcWorkItems(host: () => ItemsHost | undefined, channelId: string) {
  const [items, setItems] = createSignal<ReadonlyMap<number, SlpcListItem>>(new Map());
  createEffect(host, (current) => {
    if (!current) {
      setItems(new Map());
      return;
    }
    let generation = 0;
    const read = () => {
      const request = ++generation;
      channelItems(current, channelId).then(
        (list) => {
          if (request === generation) setItems(new Map(list.map((item) => [item.id, item])));
        },
        () => undefined,
      );
    };
    read();
    const stop = current.onChanged(read);
    return () => {
      generation += 1;
      stop();
    };
  });
  return items;
}
