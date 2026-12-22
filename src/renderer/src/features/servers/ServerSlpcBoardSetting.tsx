import { Item, ItemActions, ItemContent, ItemDescription, ItemTitle, Switch } from "@brewbot/ui";
import { useText } from "@brewbot/ui/text";
import { Show } from "solid-js";
import { createSlpcBoardEnabled } from "../slpc-board/slpc-board-enabled";
import type { SlpcBoardHost } from "../slpc-board/slpc-board-port";

export function ServerSlpcBoardSetting(props: {
  host: SlpcBoardHost;
  disabled: boolean;
  run: (key: string, action: () => Promise<void>) => Promise<boolean>;
}) {
  const { t } = useText();
  const board = createSlpcBoardEnabled(() => props.host);
  return (
    <Item>
      <ItemContent>
        <ItemTitle id="server-settings-slpc-board-label">{t("server.settings.experimentalSlpcBoard")}</ItemTitle>
        <ItemDescription>{t("server.settings.experimentalSlpcBoardDescription")}</ItemDescription>
      </ItemContent>
      <Show when={board.enabled() !== undefined}>
        <ItemActions>
          <Switch
            checked={board.enabled() === true}
            disabled={props.disabled}
            onChange={(enabled) => void props.run("slpc-board", () => board.set(enabled))}
            aria-labelledby="server-settings-slpc-board-label"
          />
        </ItemActions>
      </Show>
    </Item>
  );
}
