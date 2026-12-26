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

const SHOWN_STATES = [
  "Active",
  "Blocked",
  "New",
  "Accepted",
  "Resolved",
  "Closed",
  "Removed",
] as const satisfies readonly SlpcState[];

export function totalItems(overview: SlpcOverview): number {
  return SLPC_STATES.reduce((sum, state) => sum + overview.stateCounts[state], 0);
}

export function SlpcHarnessBlock(props: SlpcHarnessBlockProps) {
  const { t, format } = useText();
  const count = (state: SlpcState) => props.overview?.stateCounts[state] ?? 0;
  const tile = (label: string, tone: string, amount: () => number, filter: SlpcHarnessFilter) => (
    <Button
      type="button"
      variant="ghost"
      class="slpc-harness-tile"
      data-tone={tone}
      data-empty={amount() === 0 ? "" : undefined}
      onClick={() => props.onOpen(filter)}
    >
      <span>{label}</span>
      <strong>{format.number(amount())}</strong>
    </Button>
  );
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
            {tile(t("slpcTeam.block.waiting"), "waiting", () => props.overview?.pendingApproval ?? 0, {
              approval: "pending",
            })}
            <For each={SHOWN_STATES.filter((state) => state !== "Removed" || count(state) > 0)}>
              {(state) => tile(t(STATE_KEY[state]), state.toLowerCase(), () => count(state), { state })}
            </For>
          </div>
        </Match>
      </Switch>
    </section>
  );
}
