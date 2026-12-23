import { SLPC_STATES, type SlpcOverview, type SlpcState } from "@brewbot/contracts/ipc";
import { Button } from "@brewbot/ui";
import { useText } from "@brewbot/ui/text";
import { For, Match, Switch } from "solid-js";

export type SlpcHarnessBlockStatus = "loading" | "ready" | "error";

export interface SlpcHarnessFilter {
  readonly state?: SlpcState;
  readonly approval?: "pending";
}

export interface SlpcHarnessBlockProps {
  readonly status: SlpcHarnessBlockStatus;
  readonly overview: SlpcOverview | null;
  readonly onRetry: () => void;
  readonly onOpen: (filter: SlpcHarnessFilter) => void;
  readonly onNewChannel: () => void;
}

const STATE_KEY = {
  New: "slpcBoard.state.new",
  Accepted: "slpcBoard.state.accepted",
  Active: "slpcBoard.state.active",
  Resolved: "slpcBoard.state.resolved",
  Closed: "slpcBoard.state.closed",
  Blocked: "slpcBoard.state.blocked",
  Removed: "slpcBoard.state.removed",
} as const satisfies Record<SlpcState, string>;

export function totalItems(overview: SlpcOverview): number {
  return SLPC_STATES.reduce((sum, state) => sum + overview.stateCounts[state], 0);
}

export function SlpcHarnessBlock(props: SlpcHarnessBlockProps) {
  const { t } = useText();
  return (
    <section class="slpc-harness-block" aria-labelledby="slpc-harness-block-title">
      <h2 id="slpc-harness-block-title" class="slpc-harness-block-title">
        {t("slpcTeam.block.title")}
      </h2>
      <Switch>
        <Match when={props.status === "loading"}>
          <p role="status">{t("slpcBoard.loading")}</p>
        </Match>
        <Match when={props.status === "error"}>
          <p role="alert">{t("slpcTeam.block.error")}</p>
          <Button type="button" variant="outline" onClick={() => props.onRetry()}>
            {t("slpcBoard.retry")}
          </Button>
        </Match>
        <Match
          when={props.overview !== null && totalItems(props.overview) === 0 && props.overview.pendingApproval === 0}
        >
          <p>{t("slpcTeam.block.empty")}</p>
          <Button type="button" onClick={() => props.onNewChannel()}>
            {t("sidebar.new.channel")}
          </Button>
        </Match>
        <Match when={props.overview !== null}>
          <div class="slpc-harness-block-grid">
            <For each={SLPC_STATES}>
              {(state) => (
                <Button
                  type="button"
                  variant="outline"
                  class="slpc-harness-block-count"
                  data-state={state}
                  onClick={() => props.onOpen({ state })}
                >
                  <span>{t(STATE_KEY[state])}</span>
                  <span>{props.overview?.stateCounts[state] ?? 0}</span>
                </Button>
              )}
            </For>
            <Button
              type="button"
              variant="outline"
              class="slpc-harness-block-count"
              onClick={() => props.onOpen({ approval: "pending" })}
            >
              <span>{t("slpcTeam.block.waiting")}</span>
              <span>{props.overview?.pendingApproval ?? 0}</span>
            </Button>
          </div>
        </Match>
      </Switch>
    </section>
  );
}
