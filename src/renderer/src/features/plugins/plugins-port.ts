import type {
  AddPluginInput,
  AgentPluginSkill,
  ChannelPluginView,
  PluginPreview,
  PluginSummary,
  PluginUpdatePreview,
  SlpcChannelRole,
  SlpcRole,
} from "@brewbot/contracts/ipc";
import { companyBotInput } from "../slpc-board/slpc-company";

export interface PluginsHost {
  list(): Promise<PluginSummary[]>;
  preview(): Promise<PluginPreview | null>;
  previewGithub(link: string): Promise<PluginPreview>;
  add(input: AddPluginInput): Promise<PluginSummary>;
  updatePreview(pluginId: string): Promise<PluginUpdatePreview>;
  update(draftId: string): Promise<PluginSummary>;
  remove(pluginId: string): Promise<void>;
  groupsUsing(pluginId: string): Promise<string[]>;
  groupPlugins(channelId: string): Promise<ChannelPluginView[]>;
  channelNames(): Promise<{ id: string; name: string }[]>;
  install(channelId: string, pluginId: string): Promise<void>;
  uninstall(channelId: string, pluginId: string): Promise<void>;
  retry(channelId: string, target?: { pluginId?: string; agentId?: string }): Promise<void>;
  agentSkills(agentId: string): Promise<AgentPluginSkill[]>;
  agentInstall(agentId: string, pluginId: string): Promise<void>;
  agentUninstall(agentId: string, pluginId: string): Promise<void>;
  agentRetry(agentId: string): Promise<void>;
  agentUsage(pluginId: string): Promise<string[]>;
  setRole(channelId: string, agentId: string, role: SlpcRole | null): Promise<void>;
  supervisor(): Promise<string | null>;
  chief(): Promise<string | null>;
  createCompanyBot(role: SlpcRole, teamName?: string): Promise<string>;
  roles(channelId: string): Promise<SlpcChannelRole[]>;
  onChanged(listener: () => void): () => void;
}

export function desktopPluginsHost(serverId?: string): PluginsHost {
  const plugins = () => window.brewbot.plugins;
  const groups = () => window.brewbot.channelPlugins;
  return {
    list: () => plugins().list(),
    preview: () => plugins().preview(),
    previewGithub: (link) => plugins().previewGithub({ link }),
    add: (input) => plugins().add(input),
    updatePreview: (pluginId) => plugins().updatePreview({ pluginId }),
    update: (draftId) => plugins().update({ draftId }),
    remove: (pluginId) => plugins().remove({ pluginId }),
    groupsUsing: (pluginId) => groups().usage({ pluginId }, serverId),
    groupPlugins: async (channelId) => (await groups().list({ channelId }, serverId)).plugins,
    channelNames: () => window.brewbot.agent.listChannels(serverId),
    install: (channelId, pluginId) => groups().install({ channelId, pluginId }, serverId),
    uninstall: (channelId, pluginId) => groups().uninstall({ channelId, pluginId }, serverId),
    retry: (channelId, target) => groups().retry({ channelId, ...target }, serverId),
    agentSkills: async (agentId) => (await groups().forAgent({ agentId }, serverId)).skills,
    agentInstall: (agentId, pluginId) => groups().agentInstall({ agentId, pluginId }, serverId),
    agentUninstall: (agentId, pluginId) => groups().agentUninstall({ agentId, pluginId }, serverId),
    agentRetry: (agentId) => groups().agentRetry({ agentId }, serverId),
    agentUsage: (pluginId) => groups().agentUsage({ pluginId }, serverId),
    setRole: (channelId, agentId, role) =>
      window.brewbot.slpcBoard.setRole({ channelId, agentId, role }, serverId).then(() => undefined),
    supervisor: async () => (await window.brewbot.slpcBoard.overview(serverId)).supervisorAgentId,
    chief: async () => (await window.brewbot.slpcBoard.overview(serverId)).chiefAgentId,
    createCompanyBot: async (role, teamName) =>
      (await window.brewbot.agent.createAgent(companyBotInput(role, teamName), serverId)).id,
    roles: (channelId) => window.brewbot.slpcBoard.roles({ channelId }, serverId),
    onChanged(listener) {
      return window.brewbot.agent.onScopedEvent((scoped) => {
        if ((serverId === undefined || scoped.serverId === serverId) && scoped.event.type === "plugins-changed")
          listener();
      });
    },
  };
}
