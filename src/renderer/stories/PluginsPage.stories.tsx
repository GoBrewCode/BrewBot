import type { PluginSummary } from "@brewbot/contracts/ipc";
import { PluginDetailView } from "@brewbot/ui/features/plugins/PluginDetailView";
import { PluginsPageView } from "@brewbot/ui/features/plugins/PluginsPageView";
import type { PluginGroupUsage } from "@brewbot/ui/features/plugins/plugin-model";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { GROUP_USAGE_DEMO, GROUP_USAGE_MANY, PLUGIN_DEMO, PLUGIN_MANY } from "./PluginStoryFixtures";

function detailFor(plugin: PluginSummary | undefined, groups: PluginGroupUsage[]) {
  if (!plugin) return undefined;
  return (
    <PluginDetailView
      plugin={plugin}
      groups={groups}
      groupsStatus="ready"
      groupsError={null}
      busy={null}
      actionError={null}
      onBack={() => undefined}
      onRetryGroups={() => undefined}
      onUpdate={async () => undefined}
      onRemove={async () => undefined}
      onInstall={() => undefined}
      onUninstall={() => undefined}
      onRetry={() => undefined}
    />
  );
}

function PageStory(props: {
  plugins?: typeof PLUGIN_DEMO;
  status?: "loading" | "ready" | "error";
  error?: string | null;
  selectedId?: string | null;
  groups?: PluginGroupUsage[];
}) {
  const plugins = () => props.plugins ?? PLUGIN_DEMO;
  const selected = () => plugins().find((plugin) => plugin.id === props.selectedId);
  return (
    <div style={{ height: "100vh" }}>
      <PluginsPageView
        plugins={plugins()}
        status={props.status ?? "ready"}
        error={props.error ?? null}
        adding={false}
        selectedId={props.selectedId ?? null}
        onSelect={() => undefined}
        onAdd={() => undefined}
        onRetry={() => undefined}
        detail={detailFor(selected(), props.groups ?? GROUP_USAGE_DEMO)}
      />
    </div>
  );
}

const meta = {
  title: "Plugins/Plugins & skills",
  parameters: { layout: "fullscreen" },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithData: Story = {
  render: () => <PageStory selectedId={PLUGIN_DEMO[1]?.id} />,
};
export const Empty: Story = { render: () => <PageStory plugins={[]} /> };
export const Loading: Story = { render: () => <PageStory plugins={[]} status="loading" /> };
export const LoadError: Story = {
  render: () => <PageStory plugins={[]} status="error" error="Plugins could not be loaded." />,
};
export const HundredPlugins: Story = {
  render: () => <PageStory plugins={PLUGIN_MANY} selectedId={PLUGIN_MANY[0]?.id} groups={GROUP_USAGE_MANY} />,
};
