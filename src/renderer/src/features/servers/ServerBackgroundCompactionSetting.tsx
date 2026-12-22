import type { BrewBotDesktopApi } from "@brewbot/contracts/ipc";
import { Item, ItemActions, ItemContent, ItemDescription, ItemTitle, Switch } from "@brewbot/ui";
import { useText } from "@brewbot/ui/text";
import { Show } from "solid-js";
import { createHostSetting } from "../settings/host-setting-state";

export type HostBackgroundCompactionCalls = Pick<
  BrewBotDesktopApi["hostAdmin"],
  "getBackgroundCompaction" | "setBackgroundCompaction"
>;

export interface ServerBackgroundCompactionOptions {
  calls?: HostBackgroundCompactionCalls;
}

export function ServerBackgroundCompactionSetting(
  props: ServerBackgroundCompactionOptions & { serverId: string; disabled: boolean },
) {
  const { t } = useText();
  const calls = (): HostBackgroundCompactionCalls => props.calls ?? window.brewbot.hostAdmin;
  const setting = createHostSetting<boolean, boolean>({
    serverId: () => props.serverId,
    status: () => null,
    read: async (serverId) => (await calls().getBackgroundCompaction(serverId)).enabled,
    save: async (enabled, serverId) => (await calls().setBackgroundCompaction(enabled, serverId)).enabled,
    loadFailed: () => t("server.settings.backgroundCompactionLoadFailed"),
  });
  return (
    <Item>
      <ItemContent>
        <ItemTitle id="server-settings-background-compaction-label">
          {t("server.settings.backgroundCompaction")}
        </ItemTitle>
        <ItemDescription>{setting.state.error ?? t("server.settings.backgroundCompactionDescription")}</ItemDescription>
      </ItemContent>
      <Show when={setting.state.value !== null}>
        <ItemActions>
          <Switch
            checked={setting.state.value === true}
            disabled={props.disabled || setting.state.pending}
            aria-busy={setting.state.pending ? "true" : "false"}
            aria-labelledby="server-settings-background-compaction-label"
            onChange={(enabled: boolean) => void setting.choose(enabled)}
          />
        </ItemActions>
      </Show>
    </Item>
  );
}
