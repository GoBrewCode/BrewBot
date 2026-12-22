import type { AgentPluginSkill, ChannelPluginView, PluginPreview, PluginSummary } from "@brewbot/contracts/ipc";
import type { PluginGroupUsage } from "@brewbot/ui/features/plugins/plugin-model";

const UPDATED_AT = "2026-12-20T09:00:00.000Z";

export const PLUGIN_BUILT_IN: PluginSummary = {
  id: "slpc",
  name: "SLPC workflow",
  version: "1.0.0",
  description: "Planning, review and QC skills for groups.",
  revision: 3,
  builtIn: true,
  sourcePath: null,
  skills: [
    { slug: "slpc-planning", name: "slpc-planning", description: "Plan work across bots." },
    { slug: "slpc-review", name: "slpc-review", description: "Review a candidate." },
  ],
  updatedAt: UPDATED_AT,
};

export const PLUGIN_DEMO: PluginSummary[] = [
  PLUGIN_BUILT_IN,
  {
    id: "plugin-6f1c2a40-0d7e-4b8a-9c11-3e5d7a9b2f10",
    name: "Demo research pack",
    version: "0.4.0",
    description: "Demo skills for research notes.",
    revision: 2,
    builtIn: false,
    sourcePath: "/Demo/plugins/research-pack",
    skills: [{ slug: "demo-notes", name: "demo-notes", description: "Take demo notes." }],
    updatedAt: UPDATED_AT,
  },
  {
    id: "plugin-9a2b7c31-4e5f-4d60-8f7a-1b2c3d4e5f60",
    name: "Demo writing pack",
    version: "1.2.0",
    description: "Demo skills for drafting text.",
    revision: 1,
    builtIn: false,
    sourcePath: "/Demo/plugins/writing-pack",
    skills: [{ slug: "demo-draft", name: "demo-draft", description: "Draft a demo text." }],
    updatedAt: UPDATED_AT,
  },
];

export const PLUGIN_MANY: PluginSummary[] = Array.from({ length: 100 }, (_, index) => ({
  id: `plugin-demo-${index + 1}`,
  name: `Demo pack ${index + 1}`,
  version: "1.0.0",
  description: "Demo skills for notes.",
  revision: 1,
  builtIn: false,
  sourcePath: `/Demo/plugins/pack-${index + 1}`,
  skills: [{ slug: `demo-skill-${index + 1}`, name: `demo-skill-${index + 1}`, description: "Demo skill." }],
  updatedAt: UPDATED_AT,
}));

export const GROUP_USAGE_DEMO: PluginGroupUsage[] = [
  {
    channelId: "group-demo",
    name: "Demo group",
    installed: true,
    bots: [
      { agentId: "bot-lead", name: "Lead bot", state: "installed", error: null },
      {
        agentId: "bot-qc",
        name: "QC bot",
        state: "failed",
        error: "This agent already has its own skill named demo-draft.",
      },
    ],
  },
  { channelId: "group-two", name: "Second group", installed: false, bots: [] },
];

export const GROUP_USAGE_MANY: PluginGroupUsage[] = Array.from({ length: 100 }, (_, index) => ({
  channelId: `group-demo-${index + 1}`,
  name: `Demo group ${index + 1}`,
  installed: index % 3 === 0,
  bots: index % 3 === 0 ? [{ agentId: "bot-lead", name: "Lead bot", state: "installed" as const, error: null }] : [],
}));

export const GROUP_VIEWS_DEMO: ChannelPluginView[] = [
  {
    pluginId: "plugin-9a2b7c31-4e5f-4d60-8f7a-1b2c3d4e5f60",
    name: "Demo writing pack",
    version: "1.2.0",
    revision: 1,
    installedAt: UPDATED_AT,
    agents: [
      { agentId: "bot-lead", pluginId: "plugin-9a2b7c31-4e5f-4d60-8f7a-1b2c3d4e5f60", state: "installed", error: null },
      {
        agentId: "bot-qc",
        pluginId: "plugin-9a2b7c31-4e5f-4d60-8f7a-1b2c3d4e5f60",
        state: "failed",
        error: "This agent already has its own skill named demo-draft.",
      },
    ],
  },
];

export const GROUP_MEMBER_IDS = ["bot-lead", "bot-qc", "bot-peer"];

export const PLUGIN_PREVIEW_DEMO: PluginPreview = {
  draftId: "draft-demo-1",
  name: "Demo writing pack",
  version: "1.2.0",
  description: "Demo skills for drafting text.",
  sourcePath: "/Demo/plugins/writing-pack",
  skills: [
    {
      path: "/Demo/plugins/writing-pack/demo-draft",
      slug: "demo-draft",
      name: "demo-draft",
      description: "Draft a demo text.",
      problem: null,
    },
    {
      path: "/Demo/plugins/writing-pack/demo-outline",
      slug: "demo-outline",
      name: "demo-outline",
      description: "Outline a demo text.",
      problem: null,
    },
    {
      path: "/Demo/plugins/writing-pack/demo-broken",
      slug: "demo-broken",
      name: "demo-broken",
      description: "",
      problem: "The SKILL.md file has no name.",
    },
  ],
};

export const AGENT_PLUGIN_SKILLS_DEMO: AgentPluginSkill[] = [
  {
    skillId: "plugin:plugin-9a2b7c31-4e5f-4d60-8f7a-1b2c3d4e5f60:demo-draft",
    pluginId: "plugin-9a2b7c31-4e5f-4d60-8f7a-1b2c3d4e5f60",
    slug: "demo-draft",
    version: 1,
    state: "installed",
    channels: [{ id: "group-demo", name: "Demo group" }],
  },
];
