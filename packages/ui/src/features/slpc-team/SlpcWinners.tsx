import type { SlpcLeader } from "@brewbot/contracts/ipc";
import type { AgentProfile } from "@brewbot/ui/data";
import { AgentToon } from "@brewbot/ui/features/agents/AgentToon";
import { ToonCast, ToonPodium, ToonSpot } from "@brewbot/ui/features/agents/ToonStage";
import { useText } from "@brewbot/ui/text";
import { For, Show } from "solid-js";

const PLACES = [
  { index: 1, level: 4 },
  { index: 0, level: 6 },
  { index: 2, level: 2 },
] as const;

export function SlpcWinners(props: { leaders: readonly SlpcLeader[]; agents: readonly AgentProfile[] }) {
  const { t, format } = useText();
  const places = () =>
    PLACES.flatMap(({ index, level }) => {
      const leader = props.leaders[index];
      const agent = props.agents.find((entry) => entry.id === leader?.agentId);
      return leader && agent ? [{ agent, level, done: leader.done, place: index + 1 }] : [];
    });
  return (
    <section class="dashboard-overview-panel" aria-label={t("slpcTeam.winners.title")}>
      <header class="dashboard-overview-header">
        <h2 class="dashboard-overview-title">{t("slpcTeam.winners.title")}</h2>
        <span class="dashboard-overview-note">{t("slpcTeam.winners.days")}</span>
      </header>
      <Show
        when={places().length > 0}
        fallback={
          <>
            <p class="dashboard-overview-empty">{t("slpcTeam.winners.empty")}</p>
            <div class="toon-stage" data-open="">
              <ToonCast>
                <For each={PLACES}>
                  {(place) => (
                    <ToonSpot>
                      <ToonPodium level={place.level}>{format.number(place.index + 1)}</ToonPodium>
                    </ToonSpot>
                  )}
                </For>
              </ToonCast>
            </div>
          </>
        }
      >
        <div class="toon-stage" data-open="">
          <ToonCast>
            <For each={places()} keyed={(entry) => entry.agent.id}>
              {(entry) => (
                <ToonSpot>
                  <AgentToon agent={entry().agent} seed={entry().agent.id} size="md" working={entry().place === 1} />
                  <ToonPodium level={entry().level}>{format.number(entry().place)}</ToonPodium>
                  <span class="toon-name">{entry().agent.name}</span>
                  <span class="toon-name">{t("slpcTeam.winners.done", { count: format.number(entry().done) })}</span>
                </ToonSpot>
              )}
            </For>
          </ToonCast>
        </div>
      </Show>
    </section>
  );
}
