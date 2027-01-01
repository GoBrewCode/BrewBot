import type { BrewBotDesktopApi, ChannelPluginView, PluginSummary } from "@brewbot/contracts/ipc";
import { BUILT_IN_SLPC_PLUGIN_ID } from "@brewbot/contracts/ipc";

const UPDATED_AT = "2026-12-20T09:00:00.000Z";

const BUILT_IN: PluginSummary = {
  id: BUILT_IN_SLPC_PLUGIN_ID,
  name: "SLPC workflow",
  version: "1.0.0",
  description: "Planning, review and QC skills for groups.",
  revision: 3,
  builtIn: true,
  sourcePath: null,
  githubUrl: null,
  skills: [
    { slug: "slpc-planning", name: "slpc-planning", description: "Plan work across bots." },
    { slug: "slpc-review", name: "slpc-review", description: "Review a candidate." },
  ],
  updatedAt: UPDATED_AT,
};
const RESEARCH_PACK: PluginSummary = {
  id: "plugin-6f1c2a40-0d7e-4b8a-9c11-3e5d7a9b2f10",
  name: "Demo research pack",
  version: "0.4.0",
  description: "Demo skills for research notes.",
  revision: 2,
  builtIn: false,
  sourcePath: "/Users/demo/plugins/research-pack",
  githubUrl: null,
  skills: [{ slug: "demo-notes", name: "demo-notes", description: "Take demo notes." }],
  updatedAt: UPDATED_AT,
};
const WRITING_PACK: PluginSummary = {
  id: "plugin-9a2b7c31-4e5f-4d60-8f7a-1b2c3d4e5f60",
  name: "Demo writing pack",
  version: "1.2.0",
  description: "Demo skills for drafting text.",
  revision: 1,
  builtIn: false,
  sourcePath: "/Users/demo/plugins/writing-pack",
  githubUrl: "https://github.com/demo-owner/demo-plugins/tree/main/writing-pack",
  skills: [{ slug: "demo-draft", name: "demo-draft", description: "Draft a demo text." }],
  updatedAt: UPDATED_AT,
};
const PLUGINS: PluginSummary[] = [BUILT_IN, RESEARCH_PACK, WRITING_PACK];

export function mockPlugins(): BrewBotDesktopApi["plugins"] {
  return {
    takePendingListing: async () => null,
    onOpenListing: () => () => undefined,
    list: async () => PLUGINS,
    get: async ({ pluginId }) => PLUGINS.find((plugin) => plugin.id === pluginId) ?? BUILT_IN,
    preview: async () => ({
      draftId: "draft-demo-writing-pack",
      name: WRITING_PACK.name,
      version: WRITING_PACK.version,
      description: WRITING_PACK.description,
      sourcePath: "/Demo/plugins/writing-pack",
      unsupported: [],
      skills: [
        {
          path: "/Demo/plugins/writing-pack/demo-draft",
          slug: "demo-draft",
          name: "demo-draft",
          description: "Draft a demo text.",
          problem: null,
          files: [],
          scripts: [],
        },
      ],
    }),
    previewGithub: async () => ({
      draftId: "draft-demo-github-pack",
      name: WRITING_PACK.name,
      version: WRITING_PACK.version,
      description: WRITING_PACK.description,
      sourcePath: WRITING_PACK.githubUrl ?? "",
      unsupported: [],
      skills: [
        {
          path: "demo-draft",
          slug: "demo-draft",
          name: "demo-draft",
          description: "Draft a demo text.",
          problem: null,
          files: [],
          scripts: [],
        },
      ],
    }),
    add: async () => RESEARCH_PACK,
    updatePreview: async ({ pluginId }) => ({
      draftId: null,
      pluginId,
      name: RESEARCH_PACK.name,
      version: RESEARCH_PACK.version,
      nextVersion: RESEARCH_PACK.version,
      commit: null,
      nextCommit: null,
      sourcePath: "/Demo/plugins/research-pack",
      added: [],
      removed: [],
      changed: [],
      scripts: [],
      unsupported: [],
      groups: [],
      bots: [],
    }),
    update: async () => RESEARCH_PACK,
    remove: async () => undefined,
  };
}

export function mockChannelPlugins(emit: () => void): BrewBotDesktopApi["channelPlugins"] {
  const installed = new Map<string, Set<string>>([["group-demo", new Set([RESEARCH_PACK.id, WRITING_PACK.id])]]);
  const views = (channelId: string): ChannelPluginView[] =>
    [...(installed.get(channelId) ?? [])].flatMap((pluginId) => {
      const plugin = PLUGINS.find((item) => item.id === pluginId);
      if (!plugin) return [];
      return [
        {
          pluginId,
          name: plugin.name,
          version: plugin.version,
          revision: plugin.revision,
          installedAt: UPDATED_AT,
          agents: [
            { agentId: "bot-lead", pluginId, state: "installed", error: null },
            ...(pluginId === WRITING_PACK.id
              ? [
                  {
                    agentId: "bot-qc",
                    pluginId,
                    state: "failed" as const,
                    error: "This agent already has its own skill named demo-draft.",
                  },
                ]
              : [{ agentId: "bot-qc", pluginId, state: "installed" as const, error: null }]),
          ],
        },
      ];
    });
  const change = (channelId: string, pluginId: string, add: boolean) => {
    const set = installed.get(channelId) ?? new Set<string>();
    if (add) set.add(pluginId);
    else set.delete(pluginId);
    installed.set(channelId, set);
    emit();
  };
  return {
    list: async ({ channelId }) => ({ plugins: views(channelId) }),
    usage: async ({ pluginId }) => [...installed.entries()].filter(([, set]) => set.has(pluginId)).map(([id]) => id),
    install: async ({ channelId, pluginId }) => change(channelId, pluginId, true),
    uninstall: async ({ channelId, pluginId }) => change(channelId, pluginId, false),
    retry: async () => emit(),
    forAgent: async () => ({ skills: [] }),
    agentInstall: async () => emit(),
    agentUninstall: async () => emit(),
    agentRetry: async () => emit(),
    agentUsage: async () => [],
  };
}
