import type {
  SlpcApplyResult,
  SlpcApproveInput,
  SlpcApproveResult,
  SlpcAskInput,
  SlpcBoardSettings,
  SlpcChange,
  SlpcChannelRole,
  SlpcConcurrency,
  SlpcFactoryInput,
  SlpcFactoryRunPage,
  SlpcFactoryRunsInput,
  SlpcFactorySeries,
  SlpcFactorySeriesInput,
  SlpcFactorySummary,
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
  concurrency(channelId: string): Promise<SlpcConcurrency>;
  setRole(input: SlpcSetRoleInput): Promise<SlpcChannelRole[]>;
  newGoal(input: SlpcNewGoalInput): Promise<SlpcApplyResult>;
  approve(input: SlpcApproveInput): Promise<SlpcApproveResult>;
  dropItem(itemId: number): Promise<SlpcApplyResult>;
  deleteItem(itemId: number): Promise<SlpcApplyResult>;
  askForChanges(input: SlpcAskInput): Promise<SlpcApplyResult>;
  factory(input: SlpcFactoryInput): Promise<SlpcFactorySummary>;
  factorySeries(input: SlpcFactorySeriesInput): Promise<SlpcFactorySeries>;
  factoryRuns(input: SlpcFactoryRunsInput): Promise<SlpcFactoryRunPage>;
  onChanged(listener: () => void): () => void;
}

const hosts = new Map<string, SlpcBoardHost>();

export function desktopSlpcBoardHost(serverId: string): SlpcBoardHost {
  const host = hosts.get(serverId) ?? createDesktopHost(serverId);
  hosts.set(serverId, host);
  return host;
}

function createDesktopHost(serverId: string): SlpcBoardHost {
  const api = () => window.brewbot.slpcBoard;
  return {
    overview: () => api().overview(serverId),
    items: (input) => api().items(input, serverId),
    item: (itemId) => api().item({ itemId }, serverId),
    apply: (change) => api().apply(change, serverId),
    settings: () => api().enabled(serverId),
    setSettings: (input) => api().setEnabled(input, serverId),
    roles: (channelId) => api().roles({ channelId }, serverId),
    concurrency: (channelId) => api().concurrency({ channelId }, serverId),
    setRole: (input) => api().setRole(input, serverId),
    newGoal: (input) => api().newGoal(input, serverId),
    approve: (input) => api().approve(input, serverId),
    dropItem: (itemId) => api().dropItem({ itemId }, serverId),
    deleteItem: (itemId) => api().deleteItem({ itemId }, serverId),
    askForChanges: (input) => api().askForChanges(input, serverId),
    factory: (input) => api().factory(input, serverId),
    factorySeries: (input) => api().factorySeries(input, serverId),
    factoryRuns: (input) => api().factoryRuns(input, serverId),
    onChanged(listener) {
      const events = window.brewbot.agent.onScopedEvent((scoped) => {
        if (scoped.serverId === serverId && scoped.event.type === "slpc-board-changed") listener();
      });
      let online: boolean | undefined;
      const reconnect = window.brewbot.servers.onEvent((servers) => {
        const now = servers.some((server) => server.id === serverId && server.state === "online");
        if (now && online === false) listener();
        online = now;
      });
      return () => {
        events();
        reconnect();
      };
    },
  };
}
