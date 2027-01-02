import type { ProjectOverview, ProjectSummary } from "@brewbot/contracts/ipc";
import type { JSX } from "@solidjs/web";
import { createSignal, For, Match, Show, Switch } from "solid-js";
import { Button } from "../../../button";
import type { AgentProfile } from "../../../data";
import { Input } from "../../../form";
import { Plus, Search } from "../../../icons";
import { Spinner } from "../../../surface";
import { useText } from "../../../text";
import { AgentAvatar } from "../../agents/AgentAvatar";
import { COLUMN_KEY, type FactoryColumn } from "../project/factory-project-model";
import { type NeedsYouActions, NeedsYouPanel, type NeedsYouProject } from "./NeedsYouPanel";
import { ProjectCard } from "./ProjectCard";
import { ProjectPickerDialog } from "./ProjectPickerDialog";
import {
  doneTodayOf,
  filterProjects,
  needsYouOf,
  type ProjectOverviewOf,
  sortProjects,
  workingCountOf,
} from "./projects-model";

export type ProjectsStatus = "loading" | "ready" | "error";

export interface ProjectsViewProps {
  projects: readonly ProjectSummary[];
  status: ProjectsStatus;
  error?: string | undefined;
  notice?: string | undefined;
  loadError?: string | undefined;
  onRetryLoad?: () => void;
  searchError?: string | undefined;
  onRetrySearch?: () => void;
  query: string;
  onQuery: (query: string) => void;
  needsOnly: boolean;
  onNeedsOnly: (needsOnly: boolean) => void;
  overviewOf: ProjectOverviewOf;
  agents: readonly AgentProfile[];
  unassigned: readonly AgentProfile[];
  moveBusy: boolean;
  moveError?: string | undefined;
  onMoveBot: (agentId: string, channelId: string) => void;
  onOpen: (channelId: string) => void;
  onAdd: () => void;
  onRetry: () => void;
  onReattach: (channelId: string) => void;
  onSchedule?: (channelId: string) => void;
  view?: FactoryView;
  onView?: (view: FactoryView) => void;
  diagram?: JSX.Element;
  schedule?: JSX.Element;
  unassignedWork?: readonly UnassignedWork[];
  onOpenUnassigned?: (work: UnassignedWork) => void;
  onAttachUnassigned?: (work: UnassignedWork) => void;
  taskHits?: readonly ProjectTaskHit[] | null;
  onOpenTask?: (channelId: string, itemId: number) => void;
  needsActions: NeedsYouActions;
}

export interface ProjectTaskHit {
  channelId: string;
  id: number;
  title: string;
  projectName: string;
  column: FactoryColumn | null;
}

export type FactoryView = "cards" | "diagram" | "schedule";

export interface UnassignedWork {
  channelId: string;
  name: string;
  taskCount: number;
}

export function ProjectsView(props: ProjectsViewProps) {
  const { t } = useText();
  const [pickingFor, setPickingFor] = createSignal<AgentProfile | null>(null);
  const known = (): ProjectOverview[] =>
    props.projects.flatMap((project) => {
      const overview = props.overviewOf(project.channelId);
      return overview ? [overview] : [];
    });
  const hasOverview = () => known().length > 0;
  const needTasks = () => known().reduce((sum, overview) => sum + needsYouOf(overview), 0);
  const needProjects = () => known().filter((overview) => needsYouOf(overview) > 0).length;
  const cardsOn = () => props.view === undefined || props.view === "cards";
  const needsPanelOn = () =>
    needTasks() > 0 || props.needsOnly || needsProjects().some((project) => project.planItems.length > 0);
  const needsProjects = (): NeedsYouProject[] =>
    props.projects.flatMap((project) => {
      const overview = props.overviewOf(project.channelId);
      return overview
        ? [
            {
              channelId: project.channelId,
              name: project.name,
              needs: overview.needs,
              planItems: overview.planItems,
              planTotal: overview.planTotal,
            },
          ]
        : [];
    });
  const visible = () =>
    sortProjects(filterProjects(props.projects, props.query, props.needsOnly, props.overviewOf), props.overviewOf);
  const namesOf = (agents: readonly AgentProfile[]) => agents.map((agent) => agent.name).join(", ");
  const slotOn = () =>
    props.view === "schedule" ? props.schedule !== undefined : props.view === "diagram" && props.diagram !== undefined;
  const scheduleOn = () => props.view === "schedule" && props.schedule !== undefined;
  const needsHead = () => (
    <>
      <span>
        {t("factoryProjects.needs.summary", {
          tasks: hasOverview() ? t("factoryProjects.needs.tasks", { count: needTasks() }) : "--",
          projects: hasOverview() ? t("factoryProjects.needs.projects", { count: needProjects() }) : "--",
        })}
      </span>
      <Button
        variant="link"
        size="sm"
        class="factory-link"
        disabled={!hasOverview()}
        aria-pressed={props.needsOnly ? "true" : "false"}
        onClick={() => props.onNeedsOnly(!props.needsOnly)}
      >
        {props.needsOnly ? t("factoryProjects.needs.showAll") : t("factoryProjects.needs.showOnly")}
      </Button>
    </>
  );
  const views = (): { id: FactoryView; label: string }[] => [
    { id: "cards", label: t("factoryProjects.view.cards") },
    { id: "diagram", label: t("factoryProjects.view.diagram") },
    { id: "schedule", label: t("factoryProjects.view.schedule") },
  ];
  return (
    <section class="factory-page" aria-labelledby="factory-title">
      <header class="factory-topbar">
        <h1 id="factory-title" class="factory-title">
          {t("factoryProjects.page.title")}
        </h1>
        <div class="factory-grow" />
        <Show when={props.diagram !== undefined || props.schedule !== undefined}>
          <div class="factory-view-switch">
            <For each={views()}>
              {(option) => (
                <Button
                  variant="ghost"
                  size="sm"
                  class="factory-view-option"
                  aria-pressed={
                    props.view === option.id || (option.id === "cards" && props.view === undefined) ? "true" : "false"
                  }
                  onClick={() => props.onView?.(option.id)}
                >
                  {option.label}
                </Button>
              )}
            </For>
          </div>
        </Show>
        <Show when={!scheduleOn()}>
          <label class="factory-search">
            <span class="factory-sr-only">{t("factoryProjects.search.label")}</span>
            <Search aria-hidden="true" />
            <Input
              type="search"
              placeholder={t("factoryProjects.search.placeholder")}
              value={props.query}
              onInput={(event) => props.onQuery(event.currentTarget.value)}
            />
          </label>
        </Show>
        <Button variant="default" size="sm" onClick={() => props.onAdd()}>
          <Plus aria-hidden="true" />
          {t("factoryProjects.add")}
        </Button>
      </header>
      <Show when={cardsOn() ? needsPanelOn() : needTasks() > 0 || props.needsOnly}>
        <Show when={cardsOn()} fallback={<div class="factory-needs">{needsHead()}</div>}>
          <NeedsYouPanel
            head={needTasks() > 0 || props.needsOnly ? needsHead() : <span>{t("factoryProjects.needs.title")}</span>}
            projects={needsProjects()}
            agents={props.agents}
            unlisted={known().reduce((sum, overview) => sum + needsYouOf(overview) - overview.needs.length, 0)}
            working={workingCountOf(known())}
            doneToday={doneTodayOf(known())}
            actions={props.needsActions}
          />
        </Show>
      </Show>
      <Show when={props.notice}>
        {(message) => (
          <p class="factory-notice" role="alert">
            {message()}
          </p>
        )}
      </Show>
      <Show when={props.loadError}>
        {(message) => (
          <div class="factory-notice factory-notice-retry" role="alert">
            <span>{message()}</span>
            <Button variant="outline" size="sm" onClick={() => props.onRetryLoad?.()}>
              {t("factoryProjects.retry")}
            </Button>
          </div>
        )}
      </Show>
      <Show when={props.searchError}>
        {(message) => (
          <div class="factory-notice factory-notice-retry" role="alert">
            <span>{message()}</span>
            <Button variant="outline" size="sm" onClick={() => props.onRetrySearch?.()}>
              {t("factoryProjects.retry")}
            </Button>
          </div>
        )}
      </Show>
      <Show
        when={slotOn()}
        fallback={
          <Switch>
            <Match when={props.status === "loading"}>
              <div class="factory-loading" role="status">
                <Spinner size="lg" />
                <span class="factory-sr-only">{t("factoryProjects.list.loading")}</span>
              </div>
            </Match>
            <Match when={props.status === "error"}>
              <div class="factory-state" role="alert">
                <span class="factory-state-error">{props.error ?? t("factoryProjects.list.error")}</span>
                <Button variant="outline" size="sm" onClick={() => props.onRetry()}>
                  {t("factoryProjects.retry")}
                </Button>
              </div>
            </Match>
            <Match when={props.projects.length === 0}>
              <div class="factory-state">
                <strong>{t("factoryProjects.list.empty.title")}</strong>
                <span>{t("factoryProjects.list.empty.hint")}</span>
                <Button variant="default" size="sm" onClick={() => props.onAdd()}>
                  <Plus aria-hidden="true" />
                  {t("factoryProjects.add")}
                </Button>
              </div>
            </Match>
            <Match when={true}>
              <Show
                when={visible().length > 0}
                fallback={
                  (props.taskHits?.length ?? 0) > 0 || props.searchError ? undefined : (
                    <div class="factory-state">{t("factoryProjects.list.noMatch", { query: props.query.trim() })}</div>
                  )
                }
              >
                <ul class="factory-grid" aria-label={t("factoryProjects.list.label")}>
                  <For each={visible()}>
                    {(project) => (
                      <li>
                        <ProjectCard
                          project={project}
                          overview={props.overviewOf(project.channelId)}
                          agents={props.agents}
                          onOpen={props.onOpen}
                          onReattach={props.onReattach}
                          onSchedule={props.onSchedule}
                        />
                      </li>
                    )}
                  </For>
                </ul>
              </Show>
            </Match>
          </Switch>
        }
      >
        {props.view === "schedule" ? props.schedule : props.diagram}
      </Show>
      <Show when={!slotOn() && (props.taskHits?.length ?? 0) > 0}>
        <h2 class="factory-group-title">{t("factoryProjects.search.tasks")}</h2>
        <div class="factory-unassigned">
          <ul class="factory-unassigned-list factory-unassigned-rows">
            <For each={props.taskHits ?? []}>
              {(hit) => (
                <li class="factory-unassigned-row">
                  <span class="factory-unassigned-work-name">
                    #{hit.id} {hit.title}
                  </span>
                  <span class="factory-unassigned-work-count">
                    {t("factoryProjects.search.meta", {
                      project: hit.projectName,
                      state: hit.column === null ? "--" : t(COLUMN_KEY[hit.column]),
                    })}
                  </span>
                  <Button
                    variant="link"
                    size="sm"
                    class="factory-link"
                    onClick={() => props.onOpenTask?.(hit.channelId, hit.id)}
                  >
                    {t("common.open")}
                  </Button>
                </li>
              )}
            </For>
          </ul>
        </div>
      </Show>
      <Show when={!slotOn() && (props.unassignedWork?.length ?? 0) > 0}>
        <h2 class="factory-group-title">{t("factoryProjects.unassignedWork.title")}</h2>
        <div class="factory-unassigned">
          <ul class="factory-unassigned-list factory-unassigned-rows">
            <For each={props.unassignedWork ?? []}>
              {(work) => (
                <li class="factory-unassigned-row">
                  <span class="factory-unassigned-work-name">{work.name}</span>
                  <span class="factory-unassigned-work-count">
                    {t("factoryProjects.unassignedWork.tasks", { count: work.taskCount })}
                  </span>
                  <Button variant="link" size="sm" class="factory-link" onClick={() => props.onOpenUnassigned?.(work)}>
                    {t("factoryProjects.open")}
                  </Button>
                  <Button
                    variant="link"
                    size="sm"
                    class="factory-link"
                    onClick={() => props.onAttachUnassigned?.(work)}
                  >
                    {t("factoryProjects.unassignedWork.attach")}
                  </Button>
                </li>
              )}
            </For>
          </ul>
        </div>
      </Show>
      <Show when={!slotOn() && props.unassigned.length > 0}>
        <h2 class="factory-group-title">{t("factoryProjects.unassigned.title")}</h2>
        <div class="factory-unassigned">
          <p>{t("factoryProjects.unassigned.line", { names: namesOf(props.unassigned) })}</p>
          <ul class="factory-unassigned-list">
            <For each={props.unassigned}>
              {(agent) => (
                <li>
                  <AgentAvatar agent={agent} motion="idle" class="factory-face" />
                  <span>{agent.name}</span>
                  <Button variant="link" size="sm" class="factory-link" onClick={() => setPickingFor(agent)}>
                    {t("factoryProjects.unassigned.move")}
                  </Button>
                </li>
              )}
            </For>
          </ul>
        </div>
      </Show>
      <Show when={pickingFor()}>
        {(agent) => (
          <ProjectPickerDialog
            agent={agent()}
            projects={props.projects}
            busy={props.moveBusy}
            error={props.moveError}
            onPick={(channelId) => {
              props.onMoveBot(agent().id, channelId);
              setPickingFor(null);
            }}
            onClose={() => setPickingFor(null)}
          />
        )}
      </Show>
    </section>
  );
}
