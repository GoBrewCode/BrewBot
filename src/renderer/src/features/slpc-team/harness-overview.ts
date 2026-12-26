import type { SlpcOverview } from "@brewbot/contracts/ipc";
import type { SlpcHarnessBlockStatus } from "@brewbot/ui/features/slpc-team/SlpcHarnessBlock";
import { createSignal } from "solid-js";
import type { SlpcBoardHost } from "../slpc-board/slpc-board-port";

type OverviewHost = Pick<SlpcBoardHost, "overview" | "onChanged">;
const lastOverviews = new WeakMap<OverviewHost, SlpcOverview>();

export function createHarnessOverview(host: OverviewHost) {
  const known = lastOverviews.get(host) ?? null;
  const [status, setStatus] = createSignal<SlpcHarnessBlockStatus>(known ? "ready" : "loading");
  const [overview, setOverview] = createSignal<SlpcOverview | null>(known);
  let generation = 0;
  const load = () => {
    const request = ++generation;
    host.overview().then(
      (next) => {
        if (request !== generation) return;
        lastOverviews.set(host, next);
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
