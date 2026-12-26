import { SlpcHarnessBlock, type SlpcHarnessFilter } from "@brewbot/ui/features/slpc-team/SlpcHarnessBlock";
import { SlpcWinners } from "@brewbot/ui/features/slpc-team/SlpcWinners";
import { onCleanup, Show } from "solid-js";
import { useAgents } from "../agents/agents-context";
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

export function SlpcWinnersSection(props: { serverId: string }) {
  const { agentList } = useAgents();
  const block = createHarnessOverview(desktopSlpcBoardHost(props.serverId));
  onCleanup(block.dispose);
  return <SlpcWinners leaders={block.overview()?.leaders ?? []} agents={agentList()} />;
}
