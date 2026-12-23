import { PluginAddDialog } from "@brewbot/ui/features/plugins/PluginAddDialog";
import { PluginDetailView } from "@brewbot/ui/features/plugins/PluginDetailView";
import { PluginsPageView } from "@brewbot/ui/features/plugins/PluginsPageView";
import { PageHeader } from "@brewbot/ui/features/window/PageHeader";
import { useText } from "@brewbot/ui/text";
import { onCleanup, Show } from "solid-js";
import { useAgents } from "../agents/agents-context";
import { useServers } from "../servers/servers-context";
import { pluginsPageAvailable } from "./plugins-access";
import { createPluginsController } from "./plugins-controller";
import { desktopPluginsHost } from "./plugins-port";

export function PluginsPage(props: { serverId: string }) {
  const { servers } = useServers();
  const allowed = () => pluginsPageAvailable(servers().find((server) => server.id === props.serverId));
  return (
    <Show when={allowed() ? props.serverId : null} keyed>
      {(serverId) => <PluginsScreen serverId={serverId} />}
    </Show>
  );
}

function PluginsScreen(props: { serverId: string }) {
  const { t, errorMessage } = useText();
  const { agentList } = useAgents();
  const port = desktopPluginsHost(props.serverId);
  const page = createPluginsController(port, {
    message: (caught) => errorMessage(caught, t("plugin.page.loadFailed")),
    agentName: (agentId) => agentList().find((agent) => agent.id === agentId)?.name ?? agentId,
  });
  const stopListening = port.onChanged(() => {
    void page.reload();
    void page.reloadGroups();
  });
  onCleanup(() => {
    stopListening();
    page.dispose();
  });
  const selected = () => page.plugins().find((plugin) => plugin.id === page.selectedId()) ?? null;
  return (
    <main class="window-page" data-frame="window">
      <PageHeader title={t("plugin.page.title")} frame="window" />
      <PluginsPageView
        plugins={page.plugins()}
        status={page.status()}
        error={page.error()}
        adding={page.draft() !== null}
        selectedId={page.selectedId()}
        onSelect={(pluginId) => page.select(pluginId)}
        onAdd={() => void page.openAdd()}
        onRetry={() => void page.reload()}
        detail={
          <Show when={selected()}>
            {(plugin) => (
              <PluginDetailView
                plugin={plugin()}
                groups={page.groups()}
                groupsStatus={page.groupsStatus()}
                groupsError={page.groupsError()}
                busy={page.busy()}
                actionError={page.actionError()}
                onBack={() => page.select(null)}
                onRetryGroups={() => void page.reloadGroups()}
                onUpdate={() => page.update(plugin().id)}
                onRemove={() => page.remove(plugin().id)}
                onInstall={(channelId) => void page.install(channelId, plugin().id)}
                onUninstall={(channelId) => void page.uninstall(channelId, plugin().id)}
                onRetry={(channelId, target) => void page.retry(channelId, target)}
              />
            )}
          </Show>
        }
      />
      <Show when={page.draft()}>
        {(preview) => (
          <PluginAddDialog
            preview={preview()}
            pending={page.busy() === "add"}
            error={page.actionError()}
            onSubmit={(skillPaths) => void page.confirmAdd(skillPaths)}
            onCancel={() => page.cancelAdd()}
          />
        )}
      </Show>
    </main>
  );
}
