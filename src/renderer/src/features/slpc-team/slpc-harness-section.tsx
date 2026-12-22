import { SlpcHarnessBlock, type SlpcHarnessFilter } from "@brewbot/ui/features/slpc-team/SlpcHarnessBlock";
import { onCleanup, Show } from "solid-js";
import { desktopSlpcBoardHost } from "../slpc-board/slpc-board-port";
import { useUsage } from "../usage/usage-context";
import { createHarnessOverview } from "./harness-overview";
import { useSlpcTeam } from "./slpc-team-context";

export function SlpcHarnessSection(props: { serverId: string }) {
  const usage = useUsage();
  const team = useSlpcTeam();
  const block = createHarnessOverview(desktopSlpcBoardHost(props.serverId));
  onCleanup(block.dispose);
  return (
    <Show when={usage.slpcBoardEnabled() === true}>
      <SlpcHarnessBlock
        status={block.status()}
        overview={block.overview()}
        onRetry={block.retry}
        onOpen={(filter: SlpcHarnessFilter) => usage.openSlpcBoard(props.serverId, null, filter)}
        onCreateTeam={() => team.open()}
      />
    </Show>
  );
}
