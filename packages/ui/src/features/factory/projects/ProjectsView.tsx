import type { ProjectOverview, ProjectSummary } from "@brewbot/contracts/ipc";
import type { JSX } from "@solidjs/web";
import { createSignal, For, Match, Show, Switch } from "solid-js";
import { Button } from "../../../button";
import type { AgentProfile } from "../../../data";
import { Input } from "../../../form";
import { CalendarDays, Plus, Search } from "../../../icons";
import { LayoutDashboard, Workflow } from "../../../navigation-icons";
import { Spinner } from "../../../surface";
import { useText } from "../../../text";
import { AgentAvatar } from "../../agents/AgentAvatar";
import { AgentToon } from "../../agents/AgentToon";
import { PageMenuGroup, PageMenuItem, PageShell } from "../../window/PageShell";
import { COLUMN_KEY, type FactoryColumn } from "../project/factory-project-model";
import { type NeedsYouActions, NeedsYouPanel, type NeedsYouProject } from "./NeedsYouPanel";
import { ProjectCard } from "./ProjectCard";
import { ProjectPickerDialog } from "./ProjectPickerDialog";
import {
  filterProjects,
  needsYouOf,
  type ProjectOverviewOf,
  sortProjects,
  sumOf,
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
  const { t, format } = useText();
  const [pickingFor, setPickingFor] = createSignal<AgentProfile | null>(null);
  const known = (): ProjectOverview[] =>
    props.projects.flatMap((project) => {
      const overview = props.overviewOf(project.channelId);
      return overview ? [overview] : [];
    });
  const total = (pick: (overview: ProjectOverview) => number | null) => sumOf(known().map(pick));
  const totalText = (value: number | null) => (value === null ? "--" : format.number(value));
  const needTotal = () => total((overview) => needsYouOf(overview));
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
  const needsPanelOn = () => needsProjects().some((project) => project.needs.length + project.planItems.length > 0);
  const visible = () =>
    sortProjects(filterProjects(props.projects, props.query, props.needsOnly, props.overviewOf), props.overviewOf);
  const slotOn = () =>
    props.view === "schedule" ? props.schedule !== undefined : props.view === "diagram" && props.diagram !== undefined;
  const scheduleOn = () => props.view === "schedule" && props.schedule !== undefined;
  const isEmpty = () => props.projects.length === 0 && props.status === "ready";
  const cardsOn = () => !slotOn();

  const actions = () =>
    isEmpty() ? undefined : (
      <>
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
      </>
    );

  const menu = () => (
    <>
      <PageMenuGroup>
        <PageMenuItem
          label={t("factoryProjects.view.cards")}
          lead={<LayoutDashboard />}
          current={props.view === undefined || props.view === "cards"}
          onSelect={() => props.onView?.("cards")}
        />
        <Show when={props.diagram !== undefined}>
          <PageMenuItem
            label={t("factoryProjects.view.diagram")}
            lead={<Workflow />}
            current={props.view === "diagram"}
            onSelect={() => props.onView?.("diagram")}
          />
        </Show>
        <Show when={props.schedule !== undefined}>
          <PageMenuItem
            label={t("factoryProjects.view.schedule")}
            lead={<CalendarDays />}
            current={props.view === "schedule"}
            onSelect={() => props.onView?.("schedule")}
          />
        </Show>
      </PageMenuGroup>
      <Show when={props.projects.length > 0}>
        <PageMenuGroup label={t("factoryProjects.menu.projects")}>
          <For each={sortProjects(props.projects, props.overviewOf)}>
            {(project) => {
              const need = () => needsYouOf(props.overviewOf(project.channelId));
              return (
                <PageMenuItem
                  label={project.name}
                  count={need() > 0 ? format.number(need()) : undefined}
                  countTone={need() > 0 ? "need" : undefined}
                  countLabel={need() > 0 ? t("factoryProjects.menu.needCount", { count: need() }) : undefined}
                  onSelect={() => props.onOpen(project.channelId)}
                />
              );
            }}
          </For>
        </PageMenuGroup>
      </Show>
    </>
  );

  const notices = () => (
    <>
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
    </>
  );

  const tiles = () => (
    <div class="factory-tiles">
      <Button
        variant="ghost"
        size="sm"
        class="factory-tile factory-tile-action"
        disabled={known().length === 0}
        aria-pressed={props.needsOnly ? "true" : "false"}
        onClick={() => props.onNeedsOnly(!props.needsOnly)}
      >
        <span class="factory-tile-value" data-tone={(needTotal() ?? 0) > 0 ? "need" : undefined}>
          {totalText(needTotal())}
        </span>
        <span class="factory-tile-label">{t("factoryProjects.tile.needs")}</span>
        <span class="factory-tile-hint">
          {props.needsOnly ? t("factoryProjects.needs.showAll") : t("factoryProjects.needs.showOnly")}
        </span>
      </Button>
      <div class="factory-tile">
        <span class="factory-tile-value">{totalText(total((overview) => overview.running))}</span>
        <span class="factory-tile-label">{t("factoryProjects.tile.running")}</span>
      </div>
      <div class="factory-tile">
        <span class="factory-tile-value">{totalText(total((overview) => overview.doneToday))}</span>
        <span class="factory-tile-label">{t("factoryProjects.tile.doneToday")}</span>
      </div>
      <div class="factory-tile">
        <span class="factory-tile-value">{totalText(total((overview) => overview.commitsToday))}</span>
        <span class="factory-tile-label">{t("factoryProjects.tile.commits")}</span>
      </div>
    </div>
  );

  const list = () => (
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
        <div class="factory-empty">
          <Show when={props.agents.length > 0}>
            <div class="factory-empty-toons" aria-hidden="true">
              <For each={props.agents.slice(0, 3)}>
                {(agent) => <AgentToon agent={agent} seed={agent.id} size="md" />}
              </For>
            </div>
          </Show>
          <h2 class="factory-empty-title">{t("factoryProjects.list.empty.title")}</h2>
          <p class="factory-empty-hint">{t("factoryProjects.list.empty.hint")}</p>
          <ol class="factory-empty-steps">
            <li>
              <span class="factory-empty-num" aria-hidden="true">
                1
              </span>
              {t("factoryProjects.empty.step.folder")}
            </li>
            <li>
              <span class="factory-empty-num" aria-hidden="true">
                2
              </span>
              {t("factoryProjects.empty.step.bots")}
            </li>
            <li>
              <span class="factory-empty-num" aria-hidden="true">
                3
              </span>
              {t("factoryProjects.empty.step.goal")}
            </li>
          </ol>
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
  );

  const overview = () => (
    <>
      <Show when={cardsOn() && props.projects.length > 0}>{tiles()}</Show>
      <Show when={cardsOn() && needsPanelOn()}>
        <NeedsYouPanel
          projects={needsProjects()}
          agents={props.agents}
          unlisted={known().reduce((sum, overview) => sum + needsYouOf(overview) - overview.needs.length, 0)}
          working={workingCountOf(known())}
          actions={props.needsActions}
        />
      </Show>
      {list()}
      <Show when={cardsOn() && (props.taskHits?.length ?? 0) > 0}>
        <h2 class="factory-group-title">{t("factoryProjects.search.tasks")}</h2>
        <ul class="factory-rows">
          <For each={props.taskHits ?? []}>
            {(hit) => (
              <li class="factory-row">
                <span class="factory-row-name">
                  #{hit.id} {hit.title}
                </span>
                <span class="factory-row-meta">
                  {t("factoryProjects.search.meta", {
                    project: hit.projectName,
                    state: hit.column === null ? "--" : t(COLUMN_KEY[hit.column]),
                  })}
                </span>
                <Button variant="outline" size="sm" onClick={() => props.onOpenTask?.(hit.channelId, hit.id)}>
                  {t("common.open")}
                </Button>
              </li>
            )}
          </For>
        </ul>
      </Show>
      <Show when={cardsOn() && (props.unassignedWork?.length ?? 0) > 0}>
        <h2 class="factory-group-title">{t("factoryProjects.unassignedWork.title")}</h2>
        <ul class="factory-rows">
          <For each={props.unassignedWork ?? []}>
            {(work) => (
              <li class="factory-row">
                <span class="factory-row-name">{work.name}</span>
                <span class="factory-row-meta">
                  {t("factoryProjects.unassignedWork.tasks", { count: work.taskCount })}
                </span>
                <Button variant="outline" size="sm" onClick={() => props.onOpenUnassigned?.(work)}>
                  {t("factoryProjects.open")}
                </Button>
                <Button variant="outline" size="sm" onClick={() => props.onAttachUnassigned?.(work)}>
                  {t("factoryProjects.unassignedWork.attach")}
                </Button>
              </li>
            )}
          </For>
        </ul>
      </Show>
      <Show when={cardsOn() && props.projects.length > 0 && props.unassigned.length > 0}>
        <h2 class="factory-group-title">{t("factoryProjects.unassigned.title")}</h2>
        <ul class="factory-bot-grid">
          <For each={props.unassigned}>
            {(agent) => (
              <li class="factory-bot-card">
                <AgentAvatar agent={agent} motion="idle" class="factory-face" />
                <span class="factory-bot-name">{agent.name}</span>
                <Button variant="outline" size="sm" onClick={() => setPickingFor(agent)}>
                  {t("factoryProjects.unassigned.move")}
                </Button>
              </li>
            )}
          </For>
        </ul>
      </Show>
    </>
  );

  return (
    <>
      <PageShell
        titleId="factory-title"
        title={t("factoryProjects.page.title")}
        menuLabel={t("factoryProjects.menu.label")}
        menu={menu()}
        actions={actions()}
        notices={notices()}
        fill={slotOn()}
      >
        <Show when={slotOn()} fallback={overview()}>
          <div class="factory-slot">{props.view === "schedule" ? props.schedule : props.diagram}</div>
        </Show>
      </PageShell>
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
    </>
  );
}
