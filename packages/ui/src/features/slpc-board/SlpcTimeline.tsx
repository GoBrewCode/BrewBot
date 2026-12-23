import type { SlpcActivity, SlpcIntervention } from "@brewbot/contracts/ipc";
import { Badge } from "@brewbot/ui";
import { useText } from "@brewbot/ui/text";
import { For, Show } from "solid-js";
import { type SlpcBoardAgent, STATE_KEY } from "./slpc-board-model";

const EVENT_KEY = {
  assigned: "slpcBoard.event.assigned",
  state_changed: "slpcBoard.event.stateChanged",
  updated: "slpcBoard.event.updated",
  reqs_check: "slpcBoard.event.reqsCheck",
  review: "slpcBoard.event.review",
  intervention: "slpcBoard.event.intervention",
} as const;

const INTERVENTION_TYPE_KEY = {
  correction: "slpcBoard.intervention.type.correction",
  override: "slpcBoard.intervention.type.override",
  escalation: "slpcBoard.intervention.type.escalation",
  approval: "slpcBoard.intervention.type.approval",
} as const;

const INTERVENTION_SOURCE_KEY = {
  human: "slpcBoard.intervention.source.human",
  reviewer: "slpcBoard.intervention.source.reviewer",
  ci: "slpcBoard.intervention.source.ci",
  agent: "slpcBoard.intervention.source.agent",
} as const;

export function SlpcTimeline(props: {
  agents: readonly SlpcBoardAgent[];
  activity: readonly SlpcActivity[];
  interventions: readonly SlpcIntervention[];
}) {
  const { t, format } = useText();
  const when = (iso: string) => format.date(new Date(iso), { dateStyle: "medium", timeStyle: "short" });
  const named = (text: string) =>
    props.agents.reduce(
      (result, agent) => result.replaceAll(`agent:${agent.id}`, agent.name).replaceAll(agent.id, agent.name),
      text,
    );
  return (
    <div class="slpc-timeline">
      <h3 class="slpc-section-title">{t("slpcBoard.timeline.title")}</h3>
      <Show when={props.activity.length > 0} fallback={<p class="slpc-muted">{t("slpcBoard.timeline.empty")}</p>}>
        <ol class="slpc-timeline-list" aria-label={t("slpcBoard.timeline.title")}>
          <For each={props.activity}>
            {(entry) => (
              <li class="slpc-timeline-row">
                <span class="slpc-timeline-event">{t(EVENT_KEY[entry.event])}</span>
                <span class="slpc-timeline-actor">{named(entry.actor)}</span>
                {entry.oldState && entry.newState ? (
                  <span class="slpc-timeline-change">
                    {t("slpcBoard.timeline.change", {
                      old: t(STATE_KEY[entry.oldState]),
                      new: t(STATE_KEY[entry.newState]),
                    })}
                  </span>
                ) : null}
                <Show when={entry.detail !== ""}>
                  <span class="slpc-timeline-detail">{named(entry.detail)}</span>
                </Show>
                <time class="slpc-timeline-time" datetime={entry.createdAt}>
                  {when(entry.createdAt)}
                </time>
              </li>
            )}
          </For>
        </ol>
      </Show>
      <h3 class="slpc-section-title">{t("slpcBoard.interventions.title")}</h3>
      <Show
        when={props.interventions.length > 0}
        fallback={<p class="slpc-muted">{t("slpcBoard.interventions.empty")}</p>}
      >
        <ol class="slpc-timeline-list" aria-label={t("slpcBoard.interventions.title")}>
          <For each={props.interventions}>
            {(entry) => (
              <li class="slpc-timeline-row">
                <Badge variant="secondary">{t(INTERVENTION_TYPE_KEY[entry.type])}</Badge>
                <span class="slpc-timeline-actor">{t(INTERVENTION_SOURCE_KEY[entry.source])}</span>
                <span class="slpc-timeline-detail">{entry.description}</span>
                <Show when={entry.impact !== ""}>
                  <span class="slpc-timeline-impact">{entry.impact}</span>
                </Show>
                <time class="slpc-timeline-time" datetime={entry.createdAt}>
                  {when(entry.createdAt)}
                </time>
              </li>
            )}
          </For>
        </ol>
      </Show>
    </div>
  );
}
