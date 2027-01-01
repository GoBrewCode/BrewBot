import type { SlpcListItem, SlpcState } from "@brewbot/contracts/ipc";
import type { SlpcBoardHost } from "../../slpc-board/slpc-board-port";

const CLOSED: readonly SlpcState[] = ["Closed", "Removed"];

export function isOpenItem(item: SlpcListItem): boolean {
  return !CLOSED.includes(item.state);
}

/** Every work item of one project, page by page, until the host reports no more. */
export async function projectItems(host: SlpcBoardHost, channelId: string): Promise<SlpcListItem[]> {
  const items: SlpcListItem[] = [];
  for (let page = 1; ; page++) {
    const result = await host.items({ filter: { channelId }, page });
    items.push(...result.items);
    if (result.items.length === 0 || items.length >= result.total) return items;
  }
}
