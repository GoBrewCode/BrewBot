import type { SlpcOverview } from "@brewbot/contracts/ipc";
import type { SlpcHarnessBlockStatus } from "@brewbot/ui/features/slpc-team/SlpcHarnessBlock";
import { createSignal } from "solid-js";
import type { SlpcBoardHost } from "../slpc-board/slpc-board-port";

export function createHarnessOverview(host: Pick<SlpcBoardHost, "overview" | "onChanged">) {
  const [status, setStatus] = createSignal<SlpcHarnessBlockStatus>("loading");
  const [overview, setOverview] = createSignal<SlpcOverview | null>(null);
  let generation = 0;
  const load = () => {
    const request = ++generation;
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
  const stopListening = host.onChanged(load);
  return {
    status,
    overview,
    retry() {
      setStatus("loading");
      load();
    },
    dispose() {
      generation += 1;
      stopListening();
    },
  };
}
