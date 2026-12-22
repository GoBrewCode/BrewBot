import { PageHeader } from "@brewbot/ui/features/window/PageHeader";
import { useText } from "@brewbot/ui/text";
import { Show } from "solid-js";
import { useServers } from "../servers/servers-context";
import { pluginsPageAvailable } from "./plugins-access";

export function PluginsPage(props: { serverId: string }) {
  const { t } = useText();
  const { servers } = useServers();
  const allowed = () => pluginsPageAvailable(servers().find((server) => server.id === props.serverId));
  return (
    <Show when={allowed()}>
      <main class="window-page" data-frame="window">
        <PageHeader title={t("plugin.page.title")} frame="window" />
      </main>
    </Show>
  );
}
