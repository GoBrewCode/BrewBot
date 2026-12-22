import { SLPC_STATES, type SlpcState } from "@brewbot/contracts/ipc";
import { Badge, Button } from "@brewbot/ui";
import { useText } from "@brewbot/ui/text";
import { For } from "solid-js";
import { TONE_VARIANT } from "./SlpcItemList";
import { type SlpcBoardFilter, STATE_KEY, stateTone } from "./slpc-board-model";

/** One button per state with its item count. A press filters the list by that state; a second press clears it. */
export function SlpcStateCounts(props: {
  stateCounts: Readonly<Record<SlpcState, number>>;
  filter: SlpcBoardFilter;
  onFilterChange: (filter: SlpcBoardFilter) => void;
}) {
  const { t, format } = useText();
  return (
    <nav class="slpc-counts" aria-label={t("slpcBoard.counts.label")}>
      <For each={SLPC_STATES}>
        {(state) => {
          const selected = () => props.filter.state === state;
          return (
            <Button
              variant="ghost"
              size="sm"
              class="slpc-count"
              aria-pressed={selected() ? "true" : "false"}
              onClick={() => props.onFilterChange({ ...props.filter, state: selected() ? null : state })}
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
