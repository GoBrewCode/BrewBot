import type {
  SlpcApplyResult,
  SlpcBoardSettings,
  SlpcChange,
  SlpcItemDetail,
  SlpcItemPage,
  SlpcItemsInput,
  SlpcOverview,
} from "@brewbot/contracts/ipc";

export interface SlpcBoardHost {
  overview(): Promise<SlpcOverview>;
  items(input: SlpcItemsInput): Promise<SlpcItemPage>;
  item(itemId: number): Promise<SlpcItemDetail | null>;
  apply(change: SlpcChange): Promise<SlpcApplyResult>;
  settings(): Promise<SlpcBoardSettings>;
  setSettings(input: SlpcBoardSettings): Promise<SlpcBoardSettings>;
  onChanged(listener: () => void): () => void;
}

export function desktopSlpcBoardHost(serverId: string): SlpcBoardHost {
  const api = () => window.brewbot.slpcBoard;
  return {
    overview: () => api().overview(serverId),
    items: (input) => api().items(input, serverId),
    item: (itemId) => api().item({ itemId }, serverId),
    apply: (change) => api().apply(change, serverId),
    settings: () => api().enabled(serverId),
    setSettings: (input) => api().setEnabled(input, serverId),
    onChanged(listener) {
      return window.brewbot.agent.onScopedEvent((scoped) => {
        if (scoped.serverId === serverId && scoped.event.type === "slpc-board-changed") listener();
      });
    },
  };
}
