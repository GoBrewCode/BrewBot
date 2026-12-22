import { SLPC_STATES, type SlpcState } from "@brewbot/contracts/ipc";
import { Badge, Button } from "@brewbot/ui";
import { useText } from "@brewbot/ui/text";
import { For, Show } from "solid-js";
import { TONE_VARIANT } from "./SlpcItemList";
import { type SlpcBoardFilter, STATE_KEY, stateTone } from "./slpc-board-model";

export function SlpcStateCounts(props: {
  stateCounts: Readonly<Record<SlpcState, number>>;
  pendingApproval: number;
  filter: SlpcBoardFilter;
  onFilterChange: (filter: SlpcBoardFilter) => void;
}) {
  const { t, format } = useText();
  const total = () => SLPC_STATES.reduce((sum, state) => sum + props.stateCounts[state], 0);
  const everything = () => props.filter.state === null && !props.filter.approval;
  return (
    <nav class="slpc-counts" aria-label={t("slpcBoard.counts.label")}>
      <Button
        variant="ghost"
        size="sm"
        class="slpc-count"
        aria-pressed={everything() ? "true" : "false"}
        onClick={() => props.onFilterChange({ ...props.filter, state: null, approval: false })}
      >
        <span class="slpc-count-label">{t("slpcBoard.counts.all")}</span>
        <span class="slpc-count-number">{format.number(total())}</span>
      </Button>
      <Show when={props.pendingApproval > 0}>
        <Button
          variant="ghost"
          size="sm"
          class="slpc-count slpc-count-approval"
          aria-pressed={props.filter.approval ? "true" : "false"}
          onClick={() => props.onFilterChange({ ...props.filter, state: null, approval: !props.filter.approval })}
        >
          <Badge variant="warning-light">{t("slpcBoard.counts.waitingApproval")}</Badge>
          <span class="slpc-count-number">{format.number(props.pendingApproval)}</span>
        </Button>
      </Show>
      <For each={SLPC_STATES}>
        {(state) => {
          const selected = () => props.filter.state === state;
          return (
            <Button
              variant="ghost"
              size="sm"
              class="slpc-count"
              aria-pressed={selected() ? "true" : "false"}
              onClick={() =>
                props.onFilterChange({ ...props.filter, state: selected() ? null : state, approval: false })
              }
            >
              <Badge variant={TONE_VARIANT[stateTone(state)]}>{t(STATE_KEY[state])}</Badge>
              <span class="slpc-count-number">{format.number(props.stateCounts[state])}</span>
            </Button>
          );
        }}
      </For>
    </nav>
  );
}
