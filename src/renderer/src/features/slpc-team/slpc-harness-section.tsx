import type { SlpcOverview } from "@brewbot/contracts/ipc";
import {
  SlpcHarnessBlock,
  type SlpcHarnessBlockStatus,
  type SlpcHarnessFilter,
} from "@brewbot/ui/features/slpc-team/SlpcHarnessBlock";
import { createSignal, onCleanup, Show } from "solid-js";
import { desktopSlpcBoardHost } from "../slpc-board/slpc-board-port";
import { useUsage } from "../usage/usage-context";
import { useSlpcTeam } from "./slpc-team-context";

export function SlpcHarnessSection(props: { serverId: string }) {
  const usage = useUsage();
  const team = useSlpcTeam();
  const [status, setStatus] = createSignal<SlpcHarnessBlockStatus>("loading");
  const [overview, setOverview] = createSignal<SlpcOverview | null>(null);
  const host = desktopSlpcBoardHost(props.serverId);
  let generation = 0;
  const load = () => {
    const request = ++generation;
    setStatus("loading");
    host.overview().then(
      (next) => {
        if (request !== generation) return;
        setOverview(next);
        setStatus("ready");
      },
      () => {
        if (request === generation) setStatus("error");
      },
    );
  };
  load();
  onCleanup(host.onChanged(load));
  return (
    <Show when={usage.slpcBoardEnabled() === true}>
      <SlpcHarnessBlock
        status={status()}
        overview={overview()}
        onRetry={load}
        onOpen={(filter: SlpcHarnessFilter) => usage.openSlpcBoard(props.serverId, null, filter)}
        onCreateTeam={() => team.open()}
      />
    </Show>
  );
}
