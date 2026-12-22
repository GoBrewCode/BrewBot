import type { ChannelPluginView } from "@brewbot/contracts/ipc";
import { GroupPluginPicker, SlpcRoleSelect } from "@brewbot/ui/features/plugins/GroupPluginPicker";
import { GroupPluginsSection } from "@brewbot/ui/features/plugins/GroupPluginsSection";
import { createSignal } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { GROUP_MEMBER_IDS, GROUP_VIEWS_DEMO, PLUGIN_DEMO, PLUGIN_MANY } from "./PluginStoryFixtures";

const MANY_MEMBER_IDS = Array.from({ length: 100 }, (_, index) => `bot-demo-${index + 1}`);
const BOT_NAMES: Readonly<Record<string, string>> = {
  "bot-lead": "Lead bot",
  "bot-qc": "QC bot",
  "bot-peer": "Peer bot",
};
const agentName = (agentId: string) => BOT_NAMES[agentId] ?? `Demo bot ${agentId.replace(/\D+/g, "")}`;

function SectionStory(props: {
  installed?: typeof GROUP_VIEWS_DEMO;
  library?: typeof PLUGIN_DEMO;
  status?: "loading" | "ready" | "error";
  error?: string | null;
  memberIds?: readonly string[];
}) {
  return (
    <div style={{ width: "40rem", padding: "1rem" }}>
      <GroupPluginsSection
        memberIds={props.memberIds ?? GROUP_MEMBER_IDS}
        agentName={agentName}
        installed={props.installed ?? GROUP_VIEWS_DEMO}
        library={props.library ?? PLUGIN_DEMO}
        status={props.status ?? "ready"}
        error={props.error ?? null}
        busy={null}
        actionError={null}
        pending={[]}
        onReload={() => undefined}
        onInstall={() => undefined}
        onUninstall={() => undefined}
        onRetry={() => undefined}
        onRetryRoles={() => undefined}
      />
    </div>
  );
}

function PickerStory(props: { plugins: typeof PLUGIN_DEMO }) {
  const [checked, setChecked] = createSignal<string[]>(["slpc"]);
  const [role, setRole] = createSignal<"none" | "lead">("lead");
  return (
    <div style={{ width: "32rem", padding: "1rem", display: "flex", "flex-direction": "column", gap: "1rem" }}>
      <GroupPluginPicker
        plugins={props.plugins}
        checked={checked()}
        disabled={false}
        onToggle={(pluginId, on) =>
          setChecked((current) => (on ? [...current, pluginId] : current.filter((id) => id !== pluginId)))
        }
      />
      <SlpcRoleSelect label="SLPC role for Lead bot" value={role()} disabled={false} onChange={setRole} />
    </div>
  );
}

const meta = {
  title: "Plugins/Group plugins",
  parameters: { layout: "fullscreen" },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithData: Story = { render: () => <SectionStory /> };
export const Empty: Story = { render: () => <SectionStory installed={[]} /> };
export const Loading: Story = { render: () => <SectionStory status="loading" /> };
export const LoadError: Story = {
  render: () => <SectionStory status="error" error="Plugins of this group could not be loaded." />,
};
export const HundredBots: Story = {
  render: () => <SectionStory memberIds={MANY_MEMBER_IDS} />,
};
const LONG_REASON_VIEWS: ChannelPluginView[] = GROUP_VIEWS_DEMO.map((plugin) => ({
  ...plugin,
  agents: plugin.agents.map((agent) =>
    agent.state === "failed"
      ? {
          ...agent,
          error:
            "This agent already has its own skill named demo-draft, and its folder cannot be replaced while the bot is still running a task from the Demo group.",
        }
      : agent,
  ),
}));

export const LongFailureReason: Story = { render: () => <SectionStory installed={LONG_REASON_VIEWS} /> };
export const CreateGroupPicker: Story = { render: () => <PickerStory plugins={PLUGIN_DEMO} /> };
export const CreateGroupHundredPlugins: Story = { render: () => <PickerStory plugins={PLUGIN_MANY} /> };
