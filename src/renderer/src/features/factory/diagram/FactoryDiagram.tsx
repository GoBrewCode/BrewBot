import type { AgentProviderRef } from "@brewbot/contracts/agent-providers";
import type { ProjectOverview, ProjectSummary, SlpcChannelRole, SlpcRole } from "@brewbot/contracts/ipc";
import { userAssignedSkills } from "@brewbot/contracts/ipc";
import { Button, CalendarDays, ExternalLink } from "@brewbot/ui";
import "@brewbot/ui/features/factory/diagram/factory-diagram.css";
import {
  type SlpcDepartment,
  SlpcOrgChart,
  type SlpcOrgChartProps,
} from "@brewbot/ui/features/slpc-board/SlpcOrgChart";
import type { SlpcBoardAgent } from "@brewbot/ui/features/slpc-board/slpc-board-model";
import type { SlpcOrgPoint } from "@brewbot/ui/features/slpc-board/slpc-org-drag";
import { useText } from "@brewbot/ui/text";
import { createSignal, Match, onCleanup, onSettled, Show, Switch } from "solid-js";
import { AgentSkillsModal } from "../../conversation/AgentSkillsModal";
import { agentSkillCalls } from "../../conversation/skills-port";
import { desktopPluginsHost } from "../../plugins/plugins-port";

const countSkills = async (agentId: string) =>
  userAssignedSkills(await agentSkillCalls().listInstalled(agentId)).length;
const countPlugins = async (agentId: string) =>
  new Set((await desktopPluginsHost().agentSkills(agentId)).map((skill) => skill.pluginId)).size;

export type FactoryBot = SlpcBoardAgent & { provider: AgentProviderRef };

export interface FactoryDiagramProps {
  state?: "loading" | "ready" | "error" | undefined;
  onRetry?: (() => void) | undefined;
  projects: readonly ProjectSummary[];
  overviews: readonly ProjectOverview[];
  bots: readonly FactoryBot[];
  chiefId: string | null;
  /** Bot that holds the Supervisor seat of each SLPC project, keyed by channel id. */
  supervisorIds?: Readonly<Record<string, string>>;
  positions?: Readonly<Record<string, SlpcOrgPoint>> | undefined;
  onPositions?: SlpcOrgChartProps["onPositions"];
  busy?: boolean;
  /** Failed role or member change; stays until dismissed or replaced by the next one. */
  error?: string | undefined;
  /** Remote servers do not report plugins, so the plugin count is hidden. */
  remote?: boolean | undefined;
  /** Counts the skills a bot has assigned; defaults to the skills port the dialog reads. */
  loadSkillCount?: ((agentId: string) => Promise<number>) | undefined;
  /** Counts the plugins a bot uses; defaults to the plugins host. Not called when remote. */
  loadPluginCount?: ((agentId: string) => Promise<number>) | undefined;
  onSetRole: SlpcOrgChartProps["onSetRole"];
  onSetCompany: SlpcOrgChartProps["onSetCompany"];
  onSetMember?: SlpcOrgChartProps["onSetMember"];
  onOpenProject: (channelId: string) => void;
  onOpenSchedule?: ((channelId: string) => void) | undefined;
  onOpenSkills?: ((agentId: string) => void) | undefined;
}

type SkillsState = "loading" | "ready" | "error";

function departmentsOf(props: FactoryDiagramProps): SlpcDepartment[] {
  return props.projects.map((project) => {
    const overview = props.overviews.find((entry) => entry.channelId === project.channelId);
    const supervisor = props.supervisorIds?.[project.channelId];
    const roles: SlpcChannelRole[] = [];
    if (overview?.leadAgentId) roles.push({ agentId: overview.leadAgentId, role: "lead" satisfies SlpcRole });
    if (supervisor !== undefined) roles.push({ agentId: supervisor, role: "supervisor" satisfies SlpcRole });
    return {
      id: project.channelId,
      name: project.name,
      mode: project.mode,
      memberIds: overview?.agentIds ?? [],
      roles,
    };
  });
}

export function FactoryDiagram(props: FactoryDiagramProps) {
  const { t, format, errorMessage } = useText();
  const [counts, setCounts] = createSignal<Readonly<Record<string, number>>>({});
  const [dismissed, setDismissed] = createSignal<string | undefined>();
  const [managing, setManaging] = createSignal<string | null>(null);
  let manageButton: HTMLElement | undefined;
  const known = (value: number | undefined) => (value === undefined ? "--" : format.number(value));
  const overviewOf = (channelId: string) => props.overviews.find((entry) => entry.channelId === channelId);
  const projectsOf = (agentId: string) =>
    props.projects.filter((project) => overviewOf(project.channelId)?.agentIds.includes(agentId) === true);
  const botOf = (agentId: string) => props.bots.find((bot) => bot.id === agentId);
  const roleOf = (channelId: string, agentId: string): string => {
    if (overviewOf(channelId)?.leadAgentId === agentId) return t("slpcBoard.role.lead");
    if (props.supervisorIds?.[channelId] === agentId) return t("slpcBoard.role.supervisor");
    return t("factoryDiagram.bot.role.none");
  };

  const areaHeader = (department: SlpcDepartment) => {
    const project = () => props.projects.find((entry) => entry.channelId === department.id);
    const overview = () => overviewOf(department.id);
    const criteria = () => {
      const value = overview()?.criteria;
      return value
        ? t("factoryDiagram.room.criteria", { met: format.number(value.met), total: format.number(value.total) })
        : t("factoryDiagram.room.criteriaUnknown");
    };
    return (
      <>
        <svg class="factory-diagram-backdrop" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <polygon class="factory-diagram-wall-back" points="12,0 88,0 88,40 12,40" />
          <polygon class="factory-diagram-wall-left" points="0,0 12,0 12,40 0,52" />
          <polygon class="factory-diagram-wall-right" points="88,0 100,0 100,52 88,40" />
          <polygon class="factory-diagram-floor" points="0,52 12,40 88,40 100,52 100,100 0,100" />
          <polygon class="factory-diagram-lip" points="0,97 100,97 100,100 0,100" />
        </svg>
        <Show when={department.memberIds.length === 0}>
          <p class="factory-diagram-empty">{t("factoryDiagram.room.empty")}</p>
        </Show>
        <header class="factory-diagram-room-head">
          <div class="factory-diagram-room-title">
            <strong title={department.name}>{department.name}</strong>
            <Show when={project()?.mainBranch}>
              {(branch) => <span class="factory-diagram-branch">· {branch()}</span>}
            </Show>
            <span aria-hidden="true">·</span>
            <span class="factory-diagram-criteria">{criteria()}</span>
            <Show when={props.onOpenSchedule}>
              {(openSchedule) => (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t("factoryDiagram.room.schedule", { name: department.name })}
                  onClick={() => openSchedule()(department.id)}
                >
                  <CalendarDays aria-hidden="true" />
                </Button>
              )}
            </Show>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t("factoryDiagram.room.open", { name: department.name })}
              onClick={() => props.onOpenProject(department.id)}
            >
              <ExternalLink aria-hidden="true" />
            </Button>
          </div>
          <p class="factory-diagram-counts">
            <span class="factory-diagram-dot" data-tone="running" aria-hidden="true" />
            <span>
              {overview() === undefined
                ? "--"
                : t("factoryDiagram.room.running", {
                    running: format.number(overview()?.running ?? 0),
                    limit: format.number(project()?.threadLimit ?? 0),
                  })}
            </span>
            <span class="factory-diagram-dot" data-tone="needs" aria-hidden="true" />
            <span>{t("factoryDiagram.room.needsYou", { count: known(overview()?.needsYou) })}</span>
            <span class="factory-diagram-dot" data-tone="done" aria-hidden="true" />
            <span>{t("factoryDiagram.room.doneToday", { count: known(overview()?.doneToday ?? undefined) })}</span>
          </p>
        </header>
      </>
    );
  };

  const seatStatus = (channelId: string, agentId: string) => {
    const overview = overviewOf(channelId);
    if (overview === undefined) return <span class="factory-diagram-status">--</span>;
    const load = overview.agents.find((entry) => entry.agentId === agentId);
    if ((load?.needsYou ?? 0) > 0)
      return (
        <span class="factory-diagram-status" data-kind="needs">
          {t("factoryDiagram.tag.needsYou")}
        </span>
      );
    if ((load?.running ?? 0) > 0)
      return (
        <span class="factory-diagram-status" data-kind="running">
          {t("factoryDiagram.tag.running", { count: format.number(load?.running ?? 0) })}
        </span>
      );
    return <span class="factory-diagram-status">{t("factoryDiagram.tag.idle")}</span>;
  };

  const botDetail = (agentId: string) => {
    const [state, setState] = createSignal<SkillsState>("loading");
    const [skills, setSkills] = createSignal<number | null>(null);
    const [plugins, setPlugins] = createSignal<number | null>(null);
    const [reason, setReason] = createSignal("");
    let alive = true;
    onCleanup(() => {
      alive = false;
    });
    const load = () => {
      setState("loading");
      Promise.all([
        (props.loadSkillCount ?? countSkills)(agentId),
        props.remote === true ? null : (props.loadPluginCount ?? countPlugins)(agentId),
      ])
        .then(([skillCount, pluginCount]) => {
          if (!alive) return;
          setSkills(skillCount);
          setPlugins(pluginCount);
          setState("ready");
        })
        .catch((caught: unknown) => {
          if (!alive) return;
          setReason(errorMessage(caught, t("skill.loadFailed")));
          setState("error");
        });
    };
    onSettled(load);
    const shownSkills = () => counts()[agentId] ?? skills();
    const memberships = () => projectsOf(agentId);
    const shared = () => memberships().length > 1;
    return (
      <section class="factory-diagram-skills" aria-labelledby={`factory-diagram-skills-${agentId}`}>
        <h3 id={`factory-diagram-skills-${agentId}`}>{t("factoryDiagram.skills.title")}</h3>
        <ul class="factory-diagram-projects">
          {memberships().map((project) => {
            const load = overviewOf(project.channelId)?.agents.find((entry) => entry.agentId === agentId);
            return (
              <li class="factory-diagram-project-row">
                <span class="factory-diagram-project-name">{project.name}</span>
                <span>{roleOf(project.channelId, agentId)}</span>
                <span>
                  {t("factoryDiagram.room.running", {
                    running: format.number(load?.running ?? 0),
                    limit: format.number(project.threadLimit),
                  })}
                </span>
              </li>
            );
          })}
        </ul>
        <Show when={shared()}>
          <p>
            {t("factoryDiagram.bot.shared", {
              count: format.number(memberships().length),
              names: memberships()
                .map((project) => project.name)
                .join(", "),
            })}
          </p>
        </Show>
        <Show when={state() === "loading"}>
          <p role="status">{t("factoryDiagram.skills.loading")}</p>
        </Show>
        <Show when={state() === "error"}>
          <div role="alert">
            <p>{t("factoryDiagram.skills.error", { reason: reason() })}</p>
            <Button variant="outline" size="sm" onClick={load}>
              {t("factoryDiagram.skills.retry")}
            </Button>
          </div>
        </Show>
        <Show when={state() === "ready"}>
          <p>
            {shownSkills() === 0 || shownSkills() === null
              ? t("factoryDiagram.skills.none")
              : t("factoryDiagram.skills.count", { count: shownSkills() ?? 0 })}
          </p>
          <Show when={!props.remote && plugins() !== null}>
            <p>{t("factoryDiagram.skills.plugins", { count: plugins() ?? 0 })}</p>
          </Show>
        </Show>
        <Show when={props.onOpenSkills}>
          {(openSkills) => (
            <Button variant="ghost" size="sm" onClick={() => openSkills()(agentId)}>
              {t("factoryDiagram.skills.link")}
            </Button>
          )}
        </Show>
        <Button
          variant="outline"
          size="sm"
          onClick={(event) => {
            manageButton = event.currentTarget;
            setManaging(agentId);
          }}
        >
          {t("factoryDiagram.skills.manage")}
        </Button>
      </section>
    );
  };

  return (
    <>
      <div class="factory-diagram">
        <Show when={props.error !== undefined && props.error !== dismissed()}>
          <div class="factory-diagram-message" role="alert">
            <p>{props.error}</p>
            <Button variant="outline" size="sm" onClick={() => setDismissed(props.error)}>
              {t("common.close")}
            </Button>
          </div>
        </Show>
        <Switch>
          <Match when={props.state === "loading"}>
            <p class="factory-diagram-message" role="status">
              {t("factoryDiagram.loading")}
            </p>
          </Match>
          <Match when={props.state === "error"}>
            <div class="factory-diagram-message" role="alert">
              <p>{t("factoryDiagram.error")}</p>
              <Button variant="outline" size="sm" onClick={() => props.onRetry?.()}>
                {t("factoryDiagram.retry")}
              </Button>
            </div>
          </Match>
          <Match when={props.projects.length === 0}>
            <div class="factory-diagram-message">
              <strong>{t("factoryDiagram.empty.title")}</strong>
              <p>{t("factoryDiagram.empty.hint")}</p>
            </div>
          </Match>
          <Match when={true}>
            <SlpcOrgChart
              variant="factory"
              departments={departmentsOf(props)}
              chiefId={props.chiefId}
              agents={props.bots}
              busy={props.busy}
              positions={props.positions}
              onPositions={props.onPositions}
              onSetRole={props.onSetRole}
              onSetCompany={props.onSetCompany}
              onSetMember={props.onSetMember}
              onOpen={props.onOpenProject}
              supervisorShown={props.projects.some((project) => project.mode === "slpc")}
              areaHeader={areaHeader}
              seatStatus={seatStatus}
              botDetail={botDetail}
            />
          </Match>
        </Switch>
      </div>
      <Show when={managing()} keyed>
        {(agentId) => (
          <Show when={botOf(agentId)} keyed>
            {(bot) => (
              <AgentSkillsModal
                agentId={bot.id}
                agentName={bot.name}
                agentProvider={bot.provider}
                open
                onOpenChange={(open) => {
                  if (open) return;
                  setManaging(null);
                  manageButton?.focus();
                }}
                onCountChange={(count) => setCounts((current) => ({ ...current, [bot.id]: count }))}
              />
            )}
          </Show>
        )}
      </Show>
    </>
  );
}
