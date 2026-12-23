import { type AgentPluginSkillRow, AgentPluginSkillRows } from "@brewbot/ui/features/plugins/AgentPluginSkillRows";
import type { Meta, StoryObj } from "storybook-solidjs-vite";

const ROWS: AgentPluginSkillRow[] = [
  {
    skillId: "plugin:plugin-9a2b7c31-4e5f-4d60-8f7a-1b2c3d4e5f60:demo-draft",
    name: "demo-draft",
    pluginName: "Demo writing pack",
    groups: [
      { channelId: "group-demo", name: "Demo group" },
      { channelId: "group-two", name: "Second group" },
    ],
    enabled: true,
    disabled: false,
  },
  {
    skillId: "plugin:plugin-6f1c2a40-0d7e-4b8a-9c11-3e5d7a9b2f10:demo-notes",
    name: "demo-notes",
    pluginName: "Demo research pack",
    groups: [{ channelId: "group-demo", name: "Demo group" }],
    enabled: false,
    disabled: false,
  },
];

const MANY_ROWS: AgentPluginSkillRow[] = Array.from({ length: 100 }, (_, index) => ({
  skillId: `plugin:plugin-demo-${index + 1}:demo-skill-${index + 1}`,
  name: `demo-skill-${index + 1}`,
  pluginName: `Demo pack ${index + 1}`,
  groups: [{ channelId: "group-demo", name: "Demo group" }],
  enabled: index % 2 === 0,
  disabled: false,
}));

function RowsStory(props: { rows: AgentPluginSkillRow[]; canToggle?: boolean }) {
  return (
    <div style={{ width: "32rem", padding: "1rem" }}>
      <AgentPluginSkillRows
        rows={props.rows}
        canToggle={props.canToggle ?? true}
        onToggle={() => undefined}
        onOpenGroup={() => undefined}
      />
    </div>
  );
}

const meta = {
  title: "Plugins/Bot skills",
  parameters: { layout: "fullscreen" },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithData: Story = { render: () => <RowsStory rows={ROWS} /> };
export const ReadOnly: Story = { render: () => <RowsStory rows={ROWS} canToggle={false} /> };
export const Empty: Story = { render: () => <RowsStory rows={[]} /> };
export const HundredSkills: Story = { render: () => <RowsStory rows={MANY_ROWS} /> };
