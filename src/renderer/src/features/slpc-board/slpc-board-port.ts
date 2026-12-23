import type {
  SlpcApplyResult,
  SlpcApproveInput,
  SlpcApproveResult,
  SlpcAskInput,
  SlpcBoardSettings,
  SlpcChange,
  SlpcChannelRole,
  SlpcItemDetail,
  SlpcItemPage,
  SlpcItemsInput,
  SlpcNewGoalInput,
  SlpcOverview,
  SlpcSetRoleInput,
} from "@brewbot/contracts/ipc";

export interface SlpcBoardHost {
  overview(): Promise<SlpcOverview>;
  items(input: SlpcItemsInput): Promise<SlpcItemPage>;
  item(itemId: number): Promise<SlpcItemDetail | null>;
  apply(change: SlpcChange): Promise<SlpcApplyResult>;
  settings(): Promise<SlpcBoardSettings>;
  setSettings(input: SlpcBoardSettings): Promise<SlpcBoardSettings>;
  roles(channelId: string): Promise<SlpcChannelRole[]>;
  setRole(input: SlpcSetRoleInput): Promise<SlpcChannelRole[]>;
  newGoal(input: SlpcNewGoalInput): Promise<SlpcApplyResult>;
  approve(input: SlpcApproveInput): Promise<SlpcApproveResult>;
  dropItem(itemId: number): Promise<SlpcApplyResult>;
  deleteItem(itemId: number): Promise<SlpcApplyResult>;
  askForChanges(input: SlpcAskInput): Promise<SlpcApplyResult>;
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
    roles: (channelId) => api().roles({ channelId }, serverId),
    setRole: (input) => api().setRole(input, serverId),
    newGoal: (input) => api().newGoal(input, serverId),
    approve: (input) => api().approve(input, serverId),
    dropItem: (itemId) => api().dropItem({ itemId }, serverId),
    deleteItem: (itemId) => api().deleteItem({ itemId }, serverId),
    askForChanges: (input) => api().askForChanges(input, serverId),
    onChanged(listener) {
      return window.brewbot.agent.onScopedEvent((scoped) => {
        if (scoped.serverId === serverId && scoped.event.type === "slpc-board-changed") listener();
      });
    },
  };
}
