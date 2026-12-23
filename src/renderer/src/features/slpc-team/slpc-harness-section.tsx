import { SlpcHarnessBlock, type SlpcHarnessFilter } from "@brewbot/ui/features/slpc-team/SlpcHarnessBlock";
import { onCleanup, Show } from "solid-js";
import { useChannels } from "../channels/channels-context";
import { desktopSlpcBoardHost } from "../slpc-board/slpc-board-port";
import { useUsage } from "../usage/usage-context";
import { createHarnessOverview } from "./harness-overview";

export function SlpcHarnessSection(props: { serverId: string }) {
  const usage = useUsage();
  const channels = useChannels();
  const block = createHarnessOverview(desktopSlpcBoardHost(props.serverId));
  onCleanup(block.dispose);
  return (
    <Show when={usage.slpcBoardEnabled() === true}>
      <SlpcHarnessBlock
        status={block.status()}
        overview={block.overview()}
        onRetry={block.retry}
        onOpen={(filter: SlpcHarnessFilter) => usage.openSlpcBoard(props.serverId, null, filter)}
        onNewChannel={channels.create}
      />
    </Show>
  );
}
