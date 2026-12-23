import { GroupPluginsSection } from "@brewbot/ui/features/plugins/GroupPluginsSection";
import { useText } from "@brewbot/ui/text";
import { createSignal, onCleanup, Show } from "solid-js";
import { createGroupPluginsController, pendingGroupInstalls } from "./group-plugins-controller";
import { PluginAddFlow } from "./PluginAddFlow";
import { desktopPluginsHost } from "./plugins-port";

export function GroupPluginsSettings(props: {
  serverId: string;
  channelId: string;
  memberIds: readonly string[];
  agentName: (agentId: string) => string;
}) {
  const { t, errorMessage } = useText();
  const port = desktopPluginsHost(props.serverId);
  const group = createGroupPluginsController(port, props.channelId, (caught) =>
    errorMessage(caught, t("plugin.group.loadFailed")),
  );
  const stopListening = port.onChanged(() => void group.reload());
  onCleanup(() => {
    stopListening();
    group.dispose();
  });
  void group.reload();
  const [adding, setAdding] = createSignal(false);
  return (
    <>
      <GroupPluginsSection
        memberIds={props.memberIds}
        agentName={props.agentName}
        installed={group.views()}
        library={group.library()}
        status={group.status()}
        error={group.error()}
        busy={group.busy()}
        actionError={group.actionError()}
        pending={pendingGroupInstalls(props.channelId)}
        onReload={() => void group.reload()}
        onInstall={(pluginId) => void group.install(pluginId)}
        onUninstall={(pluginId) => void group.uninstall(pluginId)}
        onRetry={(target) => void group.retry(target)}
        onRetryRoles={(roles) => void group.retryRoles(roles)}
        onAddNew={() => setAdding(true)}
      />
      <Show when={adding()}>
        <PluginAddFlow
          port={port}
          installedIds={group.views().map((view) => view.pluginId)}
          message={(caught) => errorMessage(caught, t("plugin.group.loadFailed"))}
          onInstall={(pluginId) => group.install(pluginId)}
          onClose={() => setAdding(false)}
        />
      </Show>
    </>
  );
}
