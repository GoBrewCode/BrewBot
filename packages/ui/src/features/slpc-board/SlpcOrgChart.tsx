import type { SlpcChannelRole, SlpcCompanyRole, SlpcDepartmentCounts, SlpcRole } from "@brewbot/contracts/ipc";
import { Badge, Button, ExternalLink, IconButton, Link2, Maximize2, Minus, Plus, Star } from "@brewbot/ui";
import { AgentAvatar } from "@brewbot/ui/features/agents/AgentAvatar";
import { AgentToon } from "@brewbot/ui/features/agents/AgentToon";
import { useText } from "@brewbot/ui/text";
import type { JSX } from "@solidjs/web";
import { createEffect, createSignal, For, onCleanup, Show, untrack } from "solid-js";
import { isOpenRun, SlpcOrgPanel, type SlpcOrgSelection } from "./SlpcOrgPanel";
import { SlpcTeamGap } from "./SlpcTeamGap";
import { ROLE_KEY, type SlpcBoardAgent } from "./slpc-board-model";
import { beginOrgPull, followPointer, orgSpotAt, type SlpcOrgPoint, type SlpcOrgSpot } from "./slpc-org-drag";
import { type SlpcOrgWorkflow, type SlpcSeat, seatKey } from "./slpc-org-seat";

export interface SlpcDepartment {
  id: string;
  name: string;
  memberIds: readonly string[];
  roles: readonly SlpcChannelRole[];
  openItems?: Readonly<Record<string, number>>;
  counts?: SlpcDepartmentCounts | undefined;
  /** The lead bot changed since the previous read; the chart shows a warning badge. */
  leadChanged?: boolean | undefined;
  /** Simple projects have no team roles, so they show no missing-role warning. */
  mode?: "simple" | "slpc" | undefined;
}

export interface SlpcOrgChartProps {
  departments: readonly SlpcDepartment[];
  chiefId: string | null;
  agents: readonly SlpcBoardAgent[];
  busy?: boolean;
  positions?: Readonly<Record<string, SlpcOrgPoint>> | undefined;
  onPositions?: ((positions: Record<string, SlpcOrgPoint>) => void) | undefined;
  onSetRole: (channelId: string, agentId: string, role: SlpcRole | null) => void;
  onSetCompany: (role: SlpcCompanyRole, agentId: string) => void;
  onSetMember?: ((channelId: string, agentId: string, member: boolean) => void) | undefined;
  onComplete?: ((channelId: string) => void) | undefined;
  onNewDepartment?: (() => void) | undefined;
  onOpen?: ((channelId: string) => void) | undefined;
  workflows?: readonly SlpcOrgWorkflow[] | undefined;
  onConnect?: ((from: SlpcOrgSpot, to: SlpcOrgSpot | null) => void) | undefined;
  openWorkflowId?: string | undefined;
  onRunWorkflow?: ((workflowId: string, task: string) => void) | undefined;
  onRemoveWorkflow?: ((workflowId: string) => void) | undefined;
  onStopWorkflow?: ((workflowId: string) => void) | undefined;
  onOpenWorkflow?: ((workflowId: string) => void) | undefined;
  /** "factory" draws each department as an area of pedestal seats; the default is the Office look. */
  variant?: "office" | "factory" | undefined;
  /** Replaces the department title and counts (factory). */
  areaHeader?: ((department: SlpcDepartment) => JSX.Element) | undefined;
  /** Status line under a seat's name (factory). */
  seatStatus?: ((channelId: string, agentId: string) => JSX.Element) | undefined;
  /** Extra block in the side panel for the selected bot (skills, factory). */
  botDetail?: ((agentId: string) => JSX.Element) | undefined;
  /** False hides the Supervisor company card and links Chief to the departments directly. */
  supervisorShown?: boolean | undefined;
  onSelectBot?: ((channelId: string, agentId: string) => void) | undefined;
}

export function slpcCompanyHolder(departments: readonly SlpcDepartment[], role: SlpcCompanyRole): string | null {
  for (const department of departments) {
    const holder = department.roles.find((entry) => entry.role === role);
    if (holder !== undefined) return holder.agentId;
  }
  return null;
}

interface OrgLine {
  path: string;
  tone: string;
  workflowId?: string;
  running?: boolean;
}

const MIN_SCALE = 0.3;
const MAX_SCALE = 1.5;
const FIT_MARGIN = 32;
const FIT_MAX_FACTORY = 1.8;
const MAX_SCALE_FACTORY = 1.8;
const FIT_MIN_FACTORY = 0.7;
const LONE_DEPARTMENT_FILL = 0.6;
const ZOOM_STEP = 1.2;
const TEAM_ROW_GAP = 24;
const HOME: SlpcOrgPoint = { x: 0, y: 0 };

const roleText = (role: SlpcRole | null) => (role === null ? "slpcBoard.role.none" : ROLE_KEY[role]);

const across = (from: SlpcOrgPoint, to: SlpcOrgPoint) => {
  const bend = Math.max(40, Math.abs(to.x - from.x) / 2) * (to.x < from.x ? -1 : 1);
  return `M ${from.x} ${from.y} C ${from.x + bend} ${from.y}, ${to.x - bend} ${to.y}, ${to.x} ${to.y}`;
};
const down = (from: SlpcOrgPoint, to: SlpcOrgPoint, bend = Number.POSITIVE_INFINITY) => {
  const turn = Math.max(from.y, to.y - bend);
  const middle = (turn + to.y) / 2;
  return `M ${from.x} ${from.y} V ${turn} C ${from.x} ${middle}, ${to.x} ${middle}, ${to.x} ${to.y}`;
};

export function SlpcOrgChart(props: SlpcOrgChartProps) {
  const { t, format } = useText();
  let canvas: HTMLDivElement | undefined;
  let tree: HTMLDivElement | undefined;
  let arranged = false;
  const [camera, setCamera] = createSignal({ x: 0, y: 0, scale: 1 });
  const [moving, setMoving] = createSignal<(SlpcOrgPoint & { id: string }) | null>(null);
  const [lines, setLines] = createSignal<readonly OrgLine[]>([]);
  const [pull, setPull] = createSignal<(OrgLine & { over: string | null }) | null>(null);
  const [ghost, setGhost] = createSignal<{ agent: SlpcBoardAgent; at: SlpcOrgPoint; over: string | null } | null>(null);
  const [selection, setSelection] = createSignal<SlpcOrgSelection | null>(null);
  const roleIn = (department: SlpcDepartment, agentId: string): SlpcRole | null =>
    department.roles.find((entry) => entry.agentId === agentId)?.role ?? null;
  const membersWith = (department: SlpcDepartment, role: SlpcRole | null) =>
    props.agents.filter((agent) => department.memberIds.includes(agent.id) && roleIn(department, agent.id) === role);
  const supervisorId = () => slpcCompanyHolder(props.departments, "supervisor");
  const connectable = () => props.onConnect !== undefined && props.departments.length > 1;
  const [autoLayout, setAutoLayout] = createSignal(false);
  const placeOf = (id: string): SlpcOrgPoint => {
    const drag = moving();
    if (drag?.id === id) return drag;
    return autoLayout() ? HOME : (props.positions?.[id] ?? HOME);
  };
  const seatCard = (seat: SlpcSeat) =>
    tree?.querySelector(`[data-org-seat="${CSS.escape(seatKey(seat))}"]`) ??
    tree?.querySelector(`[data-org-department="${CSS.escape(seat.channelId)}"]`);
  const toneOf = (element: Element) => getComputedStyle(element).getPropertyValue("--slpc-org-tone");
  const inTree = (point: SlpcOrgPoint): SlpcOrgPoint => {
    const origin = tree?.getBoundingClientRect();
    const { scale } = untrack(camera);
    return { x: (point.x - (origin?.left ?? 0)) / scale, y: (point.y - (origin?.top ?? 0)) / scale };
  };
  const middle = (box: DOMRect) => box.top + box.height / 2;

  const measure = () => {
    if (!tree) return;
    const next: OrgLine[] = [];
    const [chief, supervisor] = tree.querySelectorAll("[data-org-company]");
    const factory = props.variant === "factory";
    const link = (from: Element, to: Element) => {
      const start = from.getBoundingClientRect();
      const end = to.getBoundingClientRect();
      next.push({
        path: down(
          inTree({ x: start.left + start.width / 2, y: start.bottom }),
          inTree({ x: end.left + end.width / 2, y: end.top }),
        ),
        tone: toneOf(to),
      });
    };
    if (chief) {
      const top = supervisor && props.supervisorShown !== false ? supervisor : null;
      if (top) link(chief, top);
      for (const area of tree.querySelectorAll("[data-org-department]")) link(top ?? chief, area);
    }
    for (const area of tree.querySelectorAll("[data-org-department]")) {
      const lead = area.querySelector("[data-org-lead]")?.getBoundingClientRect();
      if (!lead || factory) continue;
      for (const member of area.querySelectorAll(".slpc-org-team > li")) {
        const box = (member.firstElementChild ?? member).getBoundingClientRect();
        next.push({
          path: down(
            inTree({ x: lead.left + lead.width / 2, y: lead.bottom }),
            inTree({ x: box.left + box.width / 2, y: box.top }),
            TEAM_ROW_GAP,
          ),
          tone: toneOf(area),
        });
      }
    }
    for (const workflow of props.workflows ?? [])
      for (const link of workflow.links) {
        const from = seatCard(link.from);
        const to = seatCard(link.to);
        if (!from || !to) continue;
        const start = from.getBoundingClientRect();
        const end = to.getBoundingClientRect();
        const forward = end.left >= start.left;
        next.push({
          path: across(
            inTree({ x: forward ? start.right : start.left, y: middle(start) }),
            inTree({ x: forward ? end.left : end.right, y: middle(end) }),
          ),
          tone: toneOf(from),
          workflowId: workflow.id,
          running: isOpenRun(workflow.status),
        });
      }
    setLines(next);
  };
  const overlapping = () => {
    const boxes = [...(tree?.querySelectorAll("[data-org-company], [data-org-department]") ?? [])].map((node) =>
      node.getBoundingClientRect(),
    );
    return boxes.some((a, i) =>
      boxes.some(
        (b, j) => j > i && a.left < b.right - 2 && b.left < a.right - 2 && a.top < b.bottom - 2 && b.top < a.bottom - 2,
      ),
    );
  };
  createEffect(
    () => props.positions,
    () => {
      setAutoLayout(false);
    },
  );
  createEffect(
    () => [props.workflows, props.departments, props.agents, props.positions, moving(), autoLayout()],
    () => {
      if (
        props.variant === "factory" &&
        !autoLayout() &&
        Object.keys(props.positions ?? {}).length > 0 &&
        overlapping()
      )
        setAutoLayout(true);
      measure();
    },
  );

  createEffect(
    () => props.openWorkflowId,
    (workflowId) => {
      if (workflowId !== undefined) setSelection({ workflowId });
    },
  );

  const fitLimit = () => (props.variant === "factory" ? FIT_MAX_FACTORY : 1);
  const fitView = () => {
    if (!canvas || !tree) return;
    const boxes = [...tree.querySelectorAll("[data-org-company], [data-org-department]")].map((node) =>
      node.getBoundingClientRect(),
    );
    if (boxes.length === 0 || canvas.clientWidth === 0) return;
    const start = inTree({ x: Math.min(...boxes.map((box) => box.left)), y: Math.min(...boxes.map((box) => box.top)) });
    const end = inTree({
      x: Math.max(...boxes.map((box) => box.right)),
      y: Math.max(...boxes.map((box) => box.bottom)),
    });
    const width = end.x - start.x;
    const height = end.y - start.y;
    if (width <= 0 || height <= 0) return;
    const single = props.variant === "factory" && props.departments.length <= 1;
    const fillHeight = single ? canvas.clientHeight * LONE_DEPARTMENT_FILL : canvas.clientHeight - FIT_MARGIN * 2;
    const scale = Math.max(
      props.variant === "factory" ? FIT_MIN_FACTORY : MIN_SCALE,
      Math.min(fitLimit(), (canvas.clientWidth - FIT_MARGIN * 2) / width, fillHeight / height),
    );
    setCamera({
      scale,
      x: (canvas.clientWidth - width * scale) / 2 - start.x * scale,
      y: (canvas.clientHeight - height * scale) / 2 - start.y * scale,
    });
  };
  const zoom = (factor: number, at?: SlpcOrgPoint) => {
    arranged = true;
    const center = at ?? { x: (canvas?.clientWidth ?? 0) / 2, y: (canvas?.clientHeight ?? 0) / 2 };
    setCamera((from) => {
      const scale = Math.min(
        props.variant === "factory" ? MAX_SCALE_FACTORY : MAX_SCALE,
        Math.max(MIN_SCALE, from.scale * factor),
      );
      const change = scale / from.scale;
      return { scale, x: center.x - (center.x - from.x) * change, y: center.y - (center.y - from.y) * change };
    });
  };
  const observer = new ResizeObserver(() => {
    if (!arranged) fitView();
    measure();
  });
  onCleanup(() => observer.disconnect());

  const pan = (event: PointerEvent) => {
    if (event.button !== 0 || !(event.target instanceof Element)) return;
    const line = event.target.closest<SVGElement>("[data-workflow]")?.dataset.workflow;
    if (line) {
      setSelection({ workflowId: line });
      return;
    }
    if (event.target.closest("[data-org-department], button")) return;
    const start = untrack(camera);
    followPointer(event, {
      onMove: (to, from) => {
        arranged = true;
        setCamera({ ...start, x: start.x + to.x - from.x, y: start.y + to.y - from.y });
      },
      onEnd: () => undefined,
    });
    setSelection(null);
  };
  const wheel = (event: WheelEvent) => {
    event.preventDefault();
    if (event.ctrlKey || event.metaKey) {
      const origin = canvas?.getBoundingClientRect();
      zoom(Math.exp(-event.deltaY / 200), {
        x: event.clientX - (origin?.left ?? 0),
        y: event.clientY - (origin?.top ?? 0),
      });
      return;
    }
    arranged = true;
    setCamera((from) => ({ ...from, x: from.x - event.deltaX, y: from.y - event.deltaY }));
  };

  const pressArea = (event: PointerEvent & { currentTarget: HTMLElement; target: Element }, id: string) => {
    if (event.button !== 0) return;
    if (event.target.closest(".slpc-org-connector, [data-org-agent]")) {
      const source = orgSpotAt(event.target);
      if (!source || props.busy === true || !connectable()) return;
      const tone = toneOf(event.currentTarget);
      beginOrgPull(event, source.channelId, {
        onPull: (next) => setPull(next && { path: across(inTree(next.from), inTree(next.to)), tone, over: next.over }),
        onDrop: (target) => props.onConnect?.(source, target),
      });
      return;
    }
    if (event.target.closest(".slpc-org-notes button")) return;
    const start = untrack(() => placeOf(id));
    const { scale } = untrack(camera);
    setSelection({ channelId: id, agentId: null });
    if (!props.onPositions) return;
    followPointer(event, {
      onMove: (to, from) => {
        arranged = true;
        setMoving({ id, x: start.x + (to.x - from.x) / scale, y: start.y + (to.y - from.y) / scale });
      },
      onEnd: (to) => {
        const drag = untrack(moving);
        if (to && drag) props.onPositions?.({ ...props.positions, [id]: { x: drag.x, y: drag.y } });
        setMoving(null);
      },
    });
  };
  const dragBot = (event: PointerEvent, agent: SlpcBoardAgent) => {
    if (event.button !== 0 || props.busy === true || !props.onSetMember) return;
    beginOrgPull(event, null, {
      onPull: (next) => setGhost(next && { agent, at: next.to, over: next.over }),
      onDrop: ({ channelId }) => {
        const joined = props.departments.find((entry) => entry.id === channelId)?.memberIds.includes(agent.id);
        if (!joined) props.onSetMember?.(channelId, agent.id, true);
        setSelection({ channelId, agentId: agent.id });
      },
    });
  };

  const person = (department: () => SlpcDepartment, agent: () => SlpcBoardAgent, lead = false) => {
    const role = () => roleIn(department(), agent().id);
    const selected = () => {
      const current = selection();
      return (
        current !== null &&
        typeof current === "object" &&
        "channelId" in current &&
        current.channelId === department().id &&
        current.agentId === agent().id
      );
    };
    return (
      <div class="slpc-org-person" data-org-agent={agent().id} data-org-lead={lead ? "" : undefined}>
        <Show
          when={lead || props.variant === "factory"}
          fallback={<AgentAvatar agent={agent()} class="slpc-org-avatar" motion="hover" />}
        >
          <Show when={props.variant === "factory"} fallback={<AgentToon agent={agent()} seed={agent().id} size="sm" />}>
            <span class="slpc-org-stand">
              <AgentToon
                agent={agent()}
                seed={agent().id}
                size="sm"
                working={lead}
                motion={lead ? "always" : "hover"}
              />
            </span>
          </Show>
        </Show>
        <Button
          variant="ghost"
          class="slpc-org-card"
          data-org-seat={seatKey({ channelId: department().id, agentId: agent().id })}
          aria-pressed={selected() ? "true" : "false"}
          onClick={() => {
            setSelection({ channelId: department().id, agentId: agent().id });
            props.onSelectBot?.(department().id, agent().id);
          }}
        >
          <span class="slpc-org-name">
            <span title={agent().name}>{agent().name}</span>
            <Show when={props.variant !== "factory" && department().openItems?.[agent().id]}>
              {(count) => (
                <Badge variant="secondary" title={t("slpcBoard.team.working", { count: count() })}>
                  {format.number(count())}
                </Badge>
              )}
            </Show>
          </span>
          <Show when={props.variant === "factory"} fallback={<span class="slpc-muted">{t(roleText(role()))}</span>}>
            {props.seatStatus?.(department().id, agent().id)}
          </Show>
          <Show when={connectable()}>
            <span class="slpc-org-port" aria-hidden="true" />
          </Show>
        </Button>
      </div>
    );
  };
  const stat = (label: string, value: number, variant?: "urgent" | "stuck") => (
    <span
      class="slpc-org-stat"
      data-urgent={variant === "urgent" && value > 0 ? "" : undefined}
      data-stuck={variant === "stuck" && value > 0 ? "" : undefined}
    >
      <span class="slpc-org-stat-value">{format.number(value)}</span>
      <span class="slpc-org-stat-label">{label}</span>
    </span>
  );
  const idleOf = (counts: SlpcDepartmentCounts) =>
    Math.max(
      0,
      (props.departments.find((department) => department.id === counts.channelId)?.memberIds.length ?? 0) -
        (counts.busyBots ?? counts.active ?? 0),
    );
  const progress = (counts: SlpcDepartmentCounts) => {
    const label = () =>
      t("slpcBoard.org.done", { done: format.number(counts.done), total: format.number(counts.total) });
    const working = () => counts.working ?? [];
    return (
      <div class="slpc-org-progress">
        <div class="slpc-org-progress-line">
          <progress max={counts.total} value={counts.done} aria-label={label()} />
          <span aria-hidden="true">{label()}</span>
          <Show when={counts.needsYou === undefined && counts.blocked > 0}>
            <Badge variant="secondary">{t("slpcBoard.org.blocked", { count: format.number(counts.blocked) })}</Badge>
          </Show>
          <Show when={counts.needsYou === undefined && counts.pendingApproval > 0}>
            <Badge variant="secondary">
              {t("slpcBoard.org.waiting", { count: format.number(counts.pendingApproval) })}
            </Badge>
          </Show>
        </div>
        {/* Factory card: bots, working, idle, needs you, stuck, done today, current work (R-ORG-01). Older hosts show the old badges. */}
        <Show when={counts.needsYou !== undefined}>
          <div class="slpc-org-stats">
            {stat(
              t("slpcBoard.org.stat.bots"),
              props.departments.find((department) => department.id === counts.channelId)?.memberIds.length ?? 0,
            )}
            {stat(t("slpcBoard.org.stat.active"), counts.active ?? 0)}
            {stat(t("slpcBoard.org.stat.idle"), idleOf(counts))}
            {stat(t("slpcBoard.org.stat.needsYou"), counts.needsYou ?? 0, "urgent")}
            {stat(t("slpcBoard.org.stat.blocked"), counts.blocked, "stuck")}
            {stat(t("slpcBoard.org.stat.doneToday"), counts.doneToday ?? 0)}
          </div>
          <Show when={working().length > 0}>
            <ul class="slpc-org-working">
              <For each={working()}>{(title) => <li>{title}</li>}</For>
            </ul>
          </Show>
        </Show>
      </div>
    );
  };
  const area = (department: () => SlpcDepartment) => (
    <li
      class="slpc-org-department"
      style={
        props.variant === "factory"
          ? { "--department-x": `${placeOf(department().id).x}px`, "--department-y": `${placeOf(department().id).y}px` }
          : { translate: `${placeOf(department().id).x}px ${placeOf(department().id).y}px` }
      }
    >
      <fieldset
        class="slpc-org-area"
        aria-label={department().name}
        data-org-department={department().id}
        data-drop-target={(pull()?.over ?? ghost()?.over) === department().id ? "" : undefined}
        onPointerDown={(event) => pressArea(event, department().id)}
        onDragStart={(event) => event.preventDefault()}
      >
        <Show when={connectable()}>
          <IconButton
            class="slpc-org-connector"
            variant="outline"
            size="icon-sm"
            label={t("slpcBoard.org.connect.title", { name: department().name })}
            disabled={props.busy === true}
            onClick={() => props.onConnect?.({ channelId: department().id, agentId: null }, null)}
          >
            <Link2 aria-hidden="true" />
          </IconButton>
        </Show>
        <Show
          when={props.areaHeader}
          fallback={
            <h2 class="slpc-org-title">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setSelection({ channelId: department().id, agentId: null })}
              >
                {department().name}
              </Button>
              <Show when={department().leadChanged}>
                <Badge variant="destructive" title={t("slpcBoard.org.leadChanged")}>
                  {t("slpcBoard.org.leadChanged")}
                </Badge>
              </Show>
              {/* ponytail: no onOpen prop means no factory screen exists; card hides the button, add when #59 ships */}
              <Show when={props.onOpen !== undefined}>
                <IconButton
                  variant="ghost"
                  size="icon-sm"
                  data-org-open={department().id}
                  label={t("slpcBoard.org.open", { name: department().name })}
                  onClick={() => props.onOpen?.(department().id)}
                >
                  <ExternalLink aria-hidden="true" />
                </IconButton>
              </Show>
            </h2>
          }
        >
          {(header) => header()(department())}
        </Show>
        <Show when={props.variant !== "factory" && department().counts}>{(counts) => progress(counts())}</Show>
        <For each={membersWith(department(), "lead")} keyed={(agent) => agent.id}>
          {(agent) => person(department, agent, true)}
        </For>
        <ul class="slpc-org-team">
          <For
            each={(["supervisor", "peer", "qc"] as const)
              .flatMap((role) => membersWith(department(), role))
              .filter((agent) => roleIn(department(), agent.id) !== "supervisor" || agent.id !== supervisorId())}
            keyed={(agent) => agent.id}
          >
            {(agent) => <li>{person(department, agent)}</li>}
          </For>
        </ul>
        <div class="slpc-org-notes">
          <Show when={department().mode !== "simple"}>
            <SlpcTeamGap
              roles={department().roles.filter((entry) => department().memberIds.includes(entry.agentId))}
              busy={props.busy}
              onComplete={props.onComplete && (() => props.onComplete?.(department().id))}
            />
          </Show>
          <Show when={membersWith(department(), null).length > 0}>
            <div class="slpc-org-open">
              <For each={membersWith(department(), null)} keyed={(agent) => agent.id}>
                {(agent) => person(department, agent)}
              </For>
            </div>
          </Show>
        </div>
      </fieldset>
    </li>
  );
  const openLine = () => {
    const current = selection();
    return current !== null && typeof current === "object" && "workflowId" in current ? current.workflowId : undefined;
  };
  const company = (role: SlpcCompanyRole) => {
    const holder = () => props.agents.find((agent) => agent.id === (role === "chief" ? props.chiefId : supervisorId()));
    return (
      <div class="slpc-org-person" data-org-company={role}>
        <Show
          when={holder()}
          fallback={
            props.variant === "factory" ? (
              <span class="slpc-org-stand slpc-org-stand-empty" aria-hidden="true" />
            ) : undefined
          }
        >
          {(agent) =>
            props.variant === "factory" ? (
              <span class="slpc-org-stand">
                <AgentToon agent={agent()} seed={agent().id} size="md" working />
              </span>
            ) : (
              <AgentToon agent={agent()} seed={agent().id} size="md" />
            )
          }
        </Show>
        <Button
          variant="ghost"
          class="slpc-org-card"
          aria-pressed={selection() === role ? "true" : "false"}
          onClick={() => setSelection(role)}
        >
          <span class="slpc-org-name">
            <Show when={role === "chief" && (props.variant !== "factory" || holder() !== undefined)}>
              <Star aria-hidden="true" />
            </Show>
            <span>
              {holder()?.name ?? (props.variant === "factory" ? t(ROLE_KEY[role]) : t("slpcBoard.org.choose"))}
            </span>
          </span>
          <Show when={props.variant !== "factory" || holder() === undefined || role !== "chief"}>
            <span class="slpc-muted">
              {props.variant === "factory" && holder() === undefined ? t("slpcBoard.org.choose") : t(ROLE_KEY[role])}
            </span>
          </Show>
        </Button>
      </div>
    );
  };
  return (
    <section
      class={props.variant === "factory" ? "slpc-org slpc-org-factory" : "slpc-org"}
      aria-label={t("slpcBoard.org.label")}
    >
      <div
        class="slpc-org-canvas"
        ref={(element) => {
          canvas = element;
          observer.observe(element);
          element.addEventListener("wheel", wheel, { passive: false });
          element.addEventListener("pointerdown", pan);
        }}
      >
        <Show
          when={props.departments.length > 0}
          fallback={
            <div class="slpc-empty">
              <h2>{t("slpcBoard.org.empty")}</h2>
              <p>{t("slpcBoard.org.emptyHint")}</p>
            </div>
          }
        >
          <div
            class="slpc-org-tree"
            style={
              props.variant === "factory"
                ? {
                    "--camera-x": `${camera().x}px`,
                    "--camera-y": `${camera().y}px`,
                    "--factory-scale": String(camera().scale),
                  }
                : { transform: `translate(${camera().x}px, ${camera().y}px) scale(${camera().scale})` }
            }
            ref={(element) => {
              tree = element;
              observer.observe(element);
            }}
          >
            <svg class="slpc-org-lines" aria-hidden="true">
              <defs>
                <marker
                  id="slpc-org-arrow"
                  viewBox="0 0 10 10"
                  refX="9"
                  refY="5"
                  markerUnits="userSpaceOnUse"
                  markerWidth="14"
                  markerHeight="14"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 0 L 10 5 L 0 10 z" fill="context-stroke" />
                </marker>
              </defs>
              <For each={lines()}>
                {(line) => (
                  <path
                    d={line.path}
                    style={{ stroke: line.tone }}
                    data-workflow={line.workflowId}
                    data-selected={line.workflowId !== undefined && line.workflowId === openLine() ? "" : undefined}
                    marker-end={line.workflowId === undefined ? undefined : "url(#slpc-org-arrow)"}
                    data-running={line.running ? "" : undefined}
                  />
                )}
              </For>
              <Show when={pull()}>
                {(line) => (
                  <path
                    d={line().path}
                    style={{ stroke: line().tone }}
                    data-pull=""
                    marker-end="url(#slpc-org-arrow)"
                  />
                )}
              </Show>
            </svg>
            <Show
              when={
                props.variant === "factory" &&
                (props.chiefId === null || !props.agents.some((agent) => agent.id === props.chiefId))
              }
              fallback={company("chief")}
            >
              <div class="slpc-org-choose" data-org-company="chief">
                <Button variant="outline" size="sm" onClick={() => setSelection("chief")}>
                  {t("factoryDiagram.chief.choose")}
                </Button>
              </div>
            </Show>
            <Show when={props.supervisorShown !== false}>{company("supervisor")}</Show>
            <ul class="slpc-org-departments">
              <For each={props.departments} keyed={(department) => department.id}>
                {area}
              </For>
            </ul>
          </div>
          <div class="slpc-org-zoom">
            <IconButton
              variant="ghost"
              size="icon-sm"
              label={t("workflow.canvas.zoom.out")}
              onClick={() => zoom(1 / ZOOM_STEP)}
            >
              <Minus aria-hidden="true" />
            </IconButton>
            <IconButton
              variant="ghost"
              size="icon-sm"
              label={t("workflow.canvas.zoom.in")}
              onClick={() => zoom(ZOOM_STEP)}
            >
              <Plus aria-hidden="true" />
            </IconButton>
            <IconButton variant="ghost" size="icon-sm" label={t("workflow.canvas.zoom.fit")} onClick={fitView}>
              <Maximize2 aria-hidden="true" />
            </IconButton>
            <Show when={Object.keys(props.positions ?? {}).length > 0}>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  arranged = false;
                  props.onPositions?.({});
                  requestAnimationFrame(fitView);
                }}
              >
                {t("workflow.canvas.action.tidy")}
              </Button>
            </Show>
          </div>
        </Show>
      </div>
      <SlpcOrgPanel
        {...props}
        selection={selection()}
        connectable={connectable()}
        supervisorId={supervisorId()}
        onSelect={setSelection}
        onDragBot={dragBot}
      />
      <Show when={ghost()}>
        {(drag) => (
          <div class="slpc-org-ghost" style={{ left: `${drag().at.x}px`, top: `${drag().at.y}px` }}>
            <AgentAvatar agent={drag().agent} class="slpc-org-avatar" />
          </div>
        )}
      </Show>
    </section>
  );
}
