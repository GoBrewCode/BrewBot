import type { ChannelPluginAgentStatus, PluginSummary, SlpcRole } from "@brewbot/contracts/ipc";

export interface GroupRoleAssignment {
  agentId: string;
  role: SlpcRole;
}

export interface PluginGroupBot {
  agentId: string;
  name: string;
  state: ChannelPluginAgentStatus["state"];
  error: string | null;
}

export interface PluginGroupUsage {
  channelId: string;
  name: string;
  installed: boolean;
  bots: PluginGroupBot[];
}

export function filterPlugins(plugins: readonly PluginSummary[], query: string): PluginSummary[] {
  const needle = query.trim().toLowerCase();
  if (needle === "") return [...plugins];
  return plugins.filter((plugin) => `${plugin.name} ${plugin.description}`.toLowerCase().includes(needle));
}

export function filterGroups(groups: readonly PluginGroupUsage[], query: string): PluginGroupUsage[] {
  const needle = query.trim().toLowerCase();
  if (needle === "") return [...groups];
  return groups.filter((group) => group.name.toLowerCase().includes(needle));
}

export function failedBotCount(bots: readonly PluginGroupBot[]): number {
  return bots.filter((bot) => bot.state === "failed").length;
}

export function groupNames(groups: readonly PluginGroupUsage[]): string {
  return groups.map((group) => group.name).join(", ");
}

export const SLPC_PLUGIN_ID = "slpc";

export function pluginsAfterSlpcSwitch(current: readonly string[], on: boolean, touched: boolean): string[] {
  if (touched) return [...current];
  if (on) return current.includes(SLPC_PLUGIN_ID) ? [...current] : [...current, SLPC_PLUGIN_ID];
  return current.filter((pluginId) => pluginId !== SLPC_PLUGIN_ID);
}

export const UNSUPPORTED_PART_KEYS = {
  hook: "plugin.part.hook",
  command: "plugin.part.command",
  agent: "plugin.part.agent",
  mcp: "plugin.part.mcp",
} as const;
