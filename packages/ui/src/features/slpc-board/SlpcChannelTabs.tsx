import { Button } from "@brewbot/ui";
import { useText } from "@brewbot/ui/text";
import { For } from "solid-js";
import type { SlpcGroupChoice } from "./slpc-board-model";

export function SlpcChannelTabs(props: {
  groups: readonly SlpcGroupChoice[];
  value: string | null;
  onChange: (channelId: string | null) => void;
}) {
  const { t } = useText();
  const tab = (channelId: string | null, label: string) => (
    <Button
      variant="ghost"
      size="sm"
      class="slpc-view-option"
      aria-pressed={props.value === channelId ? "true" : "false"}
      onClick={() => props.onChange(channelId)}
    >
      {label}
    </Button>
  );
  return (
    <nav class="slpc-view-switch slpc-channel-tabs" aria-label={t("slpcBoard.channels.label")}>
      {tab(null, t("slpcBoard.channels.all"))}
      <For each={props.groups}>{(group) => tab(group.id, group.name)}</For>
    </nav>
  );
}
