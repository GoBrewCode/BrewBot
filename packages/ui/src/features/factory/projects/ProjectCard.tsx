import type { ProjectOverview, ProjectSummary } from "@brewbot/contracts/ipc";
import { For, Show } from "solid-js";
import { Button, IconButton } from "../../../button";
import type { AgentProfile } from "../../../data";
import { CalendarDays, RefreshCw } from "../../../icons";
import { useText } from "../../../text";
import { AgentAvatar } from "../../agents/AgentAvatar";
import { facesOf, shortPath } from "./projects-model";

export interface ProjectCardProps {
  project: ProjectSummary;
  overview: ProjectOverview | undefined;
  agents: readonly AgentProfile[];
  onOpen: (channelId: string) => void;
  onReattach: (channelId: string) => void;
  onSchedule?: ((channelId: string) => void) | undefined;
}

export function ProjectCard(props: ProjectCardProps) {
  const { t, format } = useText();
  const overview = () => props.overview;
  const faces = () => facesOf(overview()?.agentIds ?? [], (id) => props.agents.find((agent) => agent.id === id));
  const score = () => {
    const criteria = overview()?.criteria;
    return criteria ? `${format.number(criteria.met)}/${format.number(criteria.total)}` : "--";
  };
  const count = (value: number | null | undefined) =>
    value === null || value === undefined ? "--" : format.number(value);
  const idle = () => overview()?.running === 0 && overview()?.needsYou === 0;
  return (
    <article class="factory-card">
      <div class="factory-card-head">
        <Button
          variant="ghost"
          size="sm"
          class="factory-card-open"
          aria-label={t("factoryProjects.card.open", { name: props.project.name })}
          onClick={() => props.onOpen(props.project.channelId)}
        >
          {props.project.name}
        </Button>
        <div class="factory-card-actions">
          <span class="factory-card-score">{score()}</span>
          <Show when={props.onSchedule}>
            {(onSchedule) => (
              <IconButton
                variant="ghost"
                size="icon-sm"
                class="factory-card-schedule"
                label={t("factoryProjects.card.schedule", { name: props.project.name })}
                onClick={() => onSchedule()(props.project.channelId)}
              >
                <CalendarDays />
              </IconButton>
            )}
          </Show>
        </div>
      </div>
      <div class="factory-card-path">
        {shortPath(props.project.rootPath)} · {props.project.mainBranch}
      </div>
      <Show
        when={!props.project.folderMissing}
        fallback={
          <div class="factory-card-missing">
            <span>{t("factoryProjects.card.missing")}</span>
            <Button
              variant="outline"
              size="sm"
              class="factory-card-action"
              onClick={() => props.onReattach(props.project.channelId)}
            >
              <RefreshCw aria-hidden="true" />
              {t("factoryProjects.card.reattach")}
            </Button>
          </div>
        }
      >
        <Show when={faces().shown.length > 0}>
          <div class="factory-faces">
            <For each={faces().shown}>
              {(agent) => <AgentAvatar agent={agent} motion="idle" class="factory-face" />}
            </For>
            <Show when={faces().more > 0}>
              <span class="factory-faces-more">+{format.number(faces().more)}</span>
            </Show>
          </div>
        </Show>
        <div class="factory-card-stats">
          <Show
            when={overview() !== undefined && idle()}
            fallback={
              <>
                <span>
                  <i class="factory-dot" data-tone="run" aria-hidden="true" />
                  {t("factoryProjects.card.running", { count: count(overview()?.running) })}
                </span>
                <span>
                  <i class="factory-dot" data-tone="need" aria-hidden="true" />
                  {t("factoryProjects.card.needYou", { count: count(overview()?.needsYou) })}
                </span>
              </>
            }
          >
            <span>
              <i class="factory-dot" data-tone="idle" aria-hidden="true" />
              {t("factoryProjects.card.idle")}
            </span>
          </Show>
        </div>
        <div class="factory-card-doing">
          <Show when={overview() !== undefined} fallback={t("factoryProjects.card.doing", { task: "--" })}>
            <Show when={overview()?.doing} fallback={t("factoryProjects.card.noTasks")}>
              {(task) => t("factoryProjects.card.doing", { task: task() })}
            </Show>
          </Show>
        </div>
        <div class="factory-card-stats">
          <span>
            {overview()?.commitsToday == null
              ? t("factoryProjects.card.commitsUnknown")
              : t("factoryProjects.card.commits", { count: overview()?.commitsToday ?? 0 })}
          </span>
          <span>{t("factoryProjects.card.doneToday", { count: count(overview()?.doneToday) })}</span>
        </div>
      </Show>
    </article>
  );
}
