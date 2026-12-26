import { SLPC_STATES, type SlpcListItem, type SlpcState } from "@brewbot/contracts/ipc";
import { Badge, Button } from "@brewbot/ui";
import { AgentToon } from "@brewbot/ui/features/agents/AgentToon";
import { ToonCast, ToonPodium, ToonSpot, ToonStage } from "@brewbot/ui/features/agents/ToonStage";
import { useText } from "@brewbot/ui/text";
import { For, Show } from "solid-js";
import { TONE_VARIANT } from "./SlpcItemList";
import { type SlpcBoardAgent, type SlpcBoardFilter, STATE_KEY, stateTone } from "./slpc-board-model";

export interface SlpcStateStage {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  items: readonly SlpcListItem[];
  agents: readonly SlpcBoardAgent[];
}

function podiumLevel(count: number): 1 | 2 | 3 | 4 | 5 | 6 {
  if (count >= 6) return 6;
  if (count >= 5) return 5;
  if (count >= 4) return 4;
  if (count >= 3) return 3;
  if (count >= 2) return 2;
  return 1;
}

export function SlpcStateCounts(props: {
  stateCounts: Readonly<Record<SlpcState, number>>;
  pendingApproval: number;
  filter: SlpcBoardFilter;
  onFilterChange: (filter: SlpcBoardFilter) => void;
  stage?: SlpcStateStage;
}) {
  const { t, format } = useText();
  const total = () => SLPC_STATES.reduce((sum, state) => sum + props.stateCounts[state], 0);
  const everything = () => props.filter.state === null && !props.filter.approval;
  const allChip = () => (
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
  );
  const approvalChip = () => (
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
  );
  const stateChip = (state: SlpcState) => {
    const selected = () => props.filter.state === state;
    return (
      <Button
        variant="ghost"
        size="sm"
        class="slpc-count"
        aria-pressed={selected() ? "true" : "false"}
        onClick={() => props.onFilterChange({ ...props.filter, state: selected() ? null : state, approval: false })}
      >
        <Badge variant={TONE_VARIANT[stateTone(state)]}>{t(STATE_KEY[state])}</Badge>
        <span class="slpc-count-number">{format.number(props.stateCounts[state])}</span>
      </Button>
    );
  };
  const stateChips = () => (
    <>
      {allChip()}
      {approvalChip()}
      <For each={SLPC_STATES.filter((state) => props.stateCounts[state] > 0 || props.filter.state === state)}>
        {stateChip}
      </For>
    </>
  );
  const stageItems = (state: SlpcState) => {
    const ids = new Set<string>();
    for (const item of props.stage?.items ?? []) {
      if (item.state === state && !item.goal && item.assigneeAgentId !== null) ids.add(item.assigneeAgentId);
    }
    return [...ids].slice(0, 3);
  };
  const stateStand = (state: SlpcState) => {
    const selected = () => props.filter.state === state;
    const count = () => props.stateCounts[state];
    const name = () => t(STATE_KEY[state]);
    return (
      <ToonSpot>
        <Button
          variant="ghost"
          size="sm"
          class="slpc-state-stand"
          aria-label={`${name()} ${format.number(count())}`}
          aria-pressed={selected() ? "true" : "false"}
          onClick={() => props.onFilterChange({ ...props.filter, state: selected() ? null : state, approval: false })}
        >
          <span class="slpc-state-crowd">
            <For each={stageItems(state)}>
              {(id) => (
                <AgentToon
                  agent={props.stage?.agents.find((agent) => agent.id === id)}
                  seed={id}
                  size="sm"
                  working={state === "Active"}
                />
              )}
            </For>
          </span>
          <ToonPodium level={podiumLevel(count())} tone={state.toLowerCase()}>
            <span class="slpc-state-number">{format.number(count())}</span>
          </ToonPodium>
          <span class="slpc-state-name">{name()}</span>
        </Button>
      </ToonSpot>
    );
  };
  return (
    <Show
      when={props.stage}
      fallback={
        <nav class="slpc-counts" aria-label={t("slpcBoard.counts.label")}>
          {stateChips()}
        </nav>
      }
    >
      {(stage) => (
        <>
          <div class="slpc-stage">
            <ToonStage
              label={t("slpcBoard.stage.states")}
              open={stage().open}
              onOpenChange={stage().onOpenChange}
              collapsed={
                <nav class="slpc-counts" aria-label={t("slpcBoard.counts.label")}>
                  {stateChips()}
                </nav>
              }
            >
              <ToonCast>
                <For each={SLPC_STATES.filter((state) => state !== "Removed" || props.stateCounts.Removed > 0)}>
                  {stateStand}
                </For>
              </ToonCast>
            </ToonStage>
          </div>
          <Show when={stage().open}>
            <nav class="slpc-counts" aria-label={t("slpcBoard.counts.label")}>
              {allChip()}
              {approvalChip()}
            </nav>
          </Show>
        </>
      )}
    </Show>
  );
}
