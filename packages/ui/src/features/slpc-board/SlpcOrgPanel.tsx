import { INPUT_LIMITS } from "@brewbot/contracts/input-limits";
import type { SlpcCompanyRole, SlpcRole, WorkflowRunStatus, WorkflowStepStatus } from "@brewbot/contracts/ipc";
import {
  ArrowLeft,
  Badge,
  Button,
  ConfirmDialog,
  ExternalLink,
  Field,
  Link2,
  MessageSquare,
  NativeSelect,
  Pencil,
  Play,
  Plus,
  Square,
  Textarea,
  Trash2,
} from "@brewbot/ui";
import { AgentAvatar } from "@brewbot/ui/features/agents/AgentAvatar";
import { AgentToon } from "@brewbot/ui/features/agents/AgentToon";
import { useText } from "@brewbot/ui/text";
import type { JSX } from "@solidjs/web";
import { createEffect, createSignal, For, Match, Show, Switch } from "solid-js";
import type { SlpcDepartment, SlpcOrgChartProps } from "./SlpcOrgChart";
import { SlpcRoleSelect } from "./SlpcRoleSelect";
import { ROLE_KEY, type SlpcBoardAgent } from "./slpc-board-model";
import type { SlpcOrgWorkflow, SlpcSeat } from "./slpc-org-seat";

export type SlpcOrgSelection = SlpcCompanyRole | { channelId: string; agentId: string | null } | { workflowId: string };

const RUN_STATUS_KEY = {
  running: "workflow.node.running",
  stopping: "workflow.node.running",
  approval: "workflow.runs.filter.approval",
  done: "common.done",
  failed: "workflow.node.failed",
  stopped: "workflow.runs.stopped",
} as const satisfies Record<WorkflowRunStatus, string>;

const STEP_STATUS_KEY = {
  running: "workflow.node.running",
  approval: "workflow.runs.filter.approval",
  done: "common.done",
  failed: "workflow.node.failed",
  stopped: "workflow.runs.stopped",
  skipped: "slpcBoard.org.flow.skipped",
} as const satisfies Record<WorkflowStepStatus, string>;

const stepStatus = (status: WorkflowStepStatus | null) =>
  status === null ? "slpcBoard.org.flow.notRun" : STEP_STATUS_KEY[status];

export const isOpenRun = (status: WorkflowRunStatus | null) =>
  status === "running" || status === "approval" || status === "stopping";

export function SlpcOrgPanel(
  props: SlpcOrgChartProps & {
    selection: SlpcOrgSelection | null;
    connectable: boolean;
    supervisorId: string | null;
    onSelect: (selection: SlpcOrgSelection | null) => void;
    onDragBot: (event: PointerEvent, agent: SlpcBoardAgent) => void;
  },
) {
  const { t } = useText();
  const [removing, setRemoving] = createSignal<(SlpcSeat & { name: string }) | null>(null);
  const [removingFlow, setRemovingFlow] = createSignal<SlpcOrgWorkflow | null>(null);
  const picked = () =>
    props.selection !== null && typeof props.selection === "object" && "channelId" in props.selection
      ? props.selection
      : null;
  const flow = () => {
    const { selection } = props;
    return selection !== null && typeof selection === "object" && "workflowId" in selection
      ? props.workflows?.find((workflow) => workflow.id === selection.workflowId)
      : undefined;
  };
  const [task, setTask] = createSignal("");
  createEffect(
    () => flow()?.id,
    () => {
      setTask(flow()?.task ?? "");
    },
  );
  const department = () => props.departments.find((entry) => entry.id === picked()?.channelId);
  const agent = () => {
    const agentId = picked()?.agentId;
    return department()?.memberIds.includes(agentId ?? "")
      ? props.agents.find((entry) => entry.id === agentId)
      : undefined;
  };
  const roleIn = (from: SlpcDepartment, agentId: string): SlpcRole | null =>
    from.roles.find((entry) => entry.agentId === agentId)?.role ?? null;
  const back = (title: string) => (
    <header class="slpc-org-panel-head">
      <Button variant="ghost" size="icon-sm" aria-label={t("common.back")} onClick={() => props.onSelect(null)}>
        <ArrowLeft aria-hidden="true" />
      </Button>
      <h2>{title}</h2>
    </header>
  );
  const connect = (channelId: string, agentId: string | null, name: string) => (
    <Show when={props.connectable}>
      <Button
        variant="outline"
        size="sm"
        aria-label={t("slpcBoard.org.connect.title", { name })}
        disabled={props.busy === true}
        onClick={() => props.onConnect?.({ channelId, agentId }, null)}
      >
        <Link2 aria-hidden="true" />
        {t("slpcBoard.org.connect.submit")}
      </Button>
    </Show>
  );
  const status = (workflow: () => SlpcOrgWorkflow) => (
    <Show when={workflow().status}>
      {(value) => (
        <Badge variant={value() === "failed" ? "warning-light" : "secondary"}>{t(RUN_STATUS_KEY[value()])}</Badge>
      )}
    </Show>
  );
  const workflowList = (seat?: () => { channelId: string; agentId: string | null }) => {
    const shown = () =>
      (props.workflows ?? []).filter((workflow) => {
        const own = seat?.();
        return (
          !own ||
          workflow.seats.some(
            ({ channelId, agentId }) =>
              channelId === own.channelId && (own.agentId === null || own.agentId === agentId),
          )
        );
      });
    return (
      <Show when={shown().length > 0}>
        <ul class="slpc-org-workflows" aria-label={t("app.rail.workflows")}>
          <For each={shown()} keyed={(workflow) => workflow.id}>
            {(workflow) => (
              <li>
                <Button
                  variant="outline"
                  class="slpc-org-workflow"
                  onClick={() => props.onSelect({ workflowId: workflow().id })}
                >
                  <span class="slpc-org-name">{workflow().title}</span>
                  {status(workflow)}
                </Button>
              </li>
            )}
          </For>
        </ul>
      </Show>
    );
  };
  const agentName = (agentId: string) => props.agents.find((entry) => entry.id === agentId)?.name ?? agentId;
  const departmentName = (channelId: string) => props.departments.find((entry) => entry.id === channelId)?.name ?? "";
  const workflowDetail = (workflow: () => SlpcOrgWorkflow) => (
    <>
      {back(workflow().title)}
      <p class="slpc-muted">{t("slpcBoard.org.connect.about")}</p>
      <Field
        label={t("slpcBoard.org.flow.task", { name: departmentName(workflow().seats[0]?.channelId ?? "") })}
        required
      >
        <Textarea
          value={task()}
          placeholder={t("slpcBoard.org.flow.placeholder")}
          maxlength={INPUT_LIMITS.workflowNodeText}
          onValueChange={setTask}
        />
      </Field>
      <Show
        when={isOpenRun(workflow().status)}
        fallback={
          <Button
            size="sm"
            disabled={props.busy === true || task().trim() === ""}
            onClick={() => props.onRunWorkflow?.(workflow().id, task().trim())}
          >
            <Play aria-hidden="true" />
            {t("slpcBoard.org.connect.run")}
          </Button>
        }
      >
        <Button
          variant="outline"
          size="sm"
          disabled={props.busy === true || workflow().status === "stopping"}
          onClick={() => props.onStopWorkflow?.(workflow().id)}
        >
          <Square aria-hidden="true" />
          {t("workflow.node.stop")}
        </Button>
      </Show>
      <ol class="slpc-org-steps">
        <For each={workflow().steps} keyed={(step) => step.id}>
          {(step) => (
            <li class="slpc-org-step">
              <header>
                <span class="slpc-org-name">
                  {departmentName(step().seat.channelId)} · {agentName(step().seat.agentId)}
                </span>
                <Badge variant={step().status === "failed" ? "warning-light" : "secondary"}>
                  {t(stepStatus(step().status))}
                </Badge>
              </header>
              <Show when={step().text}>
                <p>{step().text}</p>
              </Show>
            </li>
          )}
        </For>
      </ol>
      <Show when={props.onOpenWorkflow}>
        <Button variant="outline" size="sm" onClick={() => props.onOpenWorkflow?.(workflow().id)}>
          <Pencil aria-hidden="true" />
          {t("slpcBoard.org.flow.edit")}
        </Button>
      </Show>
      <Show when={props.onRemoveWorkflow}>
        <Button variant="ghost" size="sm" disabled={props.busy === true} onClick={() => setRemovingFlow(workflow())}>
          <Trash2 aria-hidden="true" />
          {t("workflow.canvas.switcher.delete")}
        </Button>
      </Show>
    </>
  );
  const freeBots = () =>
    props.agents.filter(
      (entry) => entry.id !== props.chiefId && !props.departments.some((item) => item.memberIds.includes(entry.id)),
    );
  const overview = () => (
    <>
      <Show when={props.onNewDepartment}>
        {(create) => (
          <Button size="sm" onClick={() => create()()}>
            <Plus aria-hidden="true" />
            {t("slpcBoard.org.newDepartment")}
          </Button>
        )}
      </Show>
      <h2>{props.variant === "factory" ? t("factoryDiagram.bot.list") : t("slpcBoard.org.bots")}</h2>
      <Show when={props.onSetMember}>
        <p class="slpc-muted">
          {props.variant === "factory" ? t("factoryDiagram.side.hint") : t("slpcBoard.org.dragBot")}
        </p>
      </Show>
      <Show when={props.variant === "factory" && freeBots().length === 0}>
        <p class="slpc-muted">{t("factoryDiagram.side.none")}</p>
      </Show>
      <ul class="slpc-org-bots">
        <For each={props.agents} keyed={(entry) => entry.id}>
          {(entry) => (
            <li>
              <Button
                variant="ghost"
                class="slpc-org-bot"
                onPointerDown={(event: PointerEvent) => props.onDragBot(event, entry())}
                onDragStart={(event: DragEvent) => event.preventDefault()}
                onClick={() => {
                  const home = props.departments.find((item) => item.memberIds.includes(entry().id));
                  if (home) props.onSelect({ channelId: home.id, agentId: entry().id });
                }}
              >
                <AgentAvatar agent={entry()} class="slpc-org-avatar" motion="hover" />
                <span class="slpc-org-name">{entry().name}</span>
              </Button>
            </li>
          )}
        </For>
      </ul>
      <Show when={props.connectable}>
        <h2>{t("app.rail.workflows")}</h2>
        <p class="slpc-muted">{t("slpcBoard.org.connect.hint")}</p>
        {workflowList()}
      </Show>
    </>
  );
  const holderOf = (role: SlpcCompanyRole) => (role === "chief" ? props.chiefId : props.supervisorId) ?? "";
  const company = (role: () => SlpcCompanyRole) => (
    <>
      {back(t(ROLE_KEY[role()]))}
      <NativeSelect
        class="slpc-role-select"
        aria-label={t(role() === "chief" ? "slpcBoard.org.chief" : ROLE_KEY[role()])}
        value={holderOf(role())}
        disabled={props.busy === true}
        onChange={(event) => {
          const next = event.currentTarget.value;
          event.currentTarget.value = holderOf(role());
          if (next !== "") props.onSetCompany(role(), next);
        }}
      >
        <option value="" disabled>
          {t("slpcBoard.org.choose")}
        </option>
        <For each={props.agents}>{(entry) => <option value={entry.id}>{entry.name}</option>}</For>
      </NativeSelect>
      <Show when={props.variant === "factory" && props.agents.find((entry) => entry.id === holderOf(role()))} keyed>
        {(bot) => (
          <>
            <div class="slpc-org-portrait">
              <AgentToon agent={bot} seed={bot.id} size="lg" />
              <span class="slpc-org-name">{bot.name}</span>
            </div>
            {props.botDetail?.(bot.id)}
          </>
        )}
      </Show>
    </>
  );
  const backToBots = () => (
    <Button variant="ghost" size="sm" class="slpc-org-back" onClick={() => props.onSelect(null)}>
      <ArrowLeft aria-hidden="true" />
      {t("factoryDiagram.bot.back")}
    </Button>
  );
  const seat = (home: () => SlpcDepartment, bot: () => SlpcBoardAgent): JSX.Element => (
    <>
      {props.variant === "factory" ? backToBots() : back(bot().name)}
      <div class="slpc-org-portrait">
        <AgentToon agent={bot()} seed={bot().id} size="lg" />
        <span class="slpc-muted">{home().name}</span>
      </div>
      <SlpcRoleSelect
        agentName={bot().name}
        value={roleIn(home(), bot().id)}
        disabled={props.busy === true}
        onChange={(role) => props.onSetRole(home().id, bot().id, role)}
      />
      {connect(home().id, bot().id, bot().name)}
      {workflowList(() => ({ channelId: home().id, agentId: bot().id }))}
      <Show when={props.botDetail}>
        {(detail) => (
          <Show when={bot().id} keyed>
            {(id) => detail()(id)}
          </Show>
        )}
      </Show>
      <Show when={props.onSetMember}>
        <Button
          variant="ghost"
          size="sm"
          disabled={props.busy === true}
          onClick={() => setRemoving({ channelId: home().id, agentId: bot().id, name: bot().name })}
        >
          <Trash2 aria-hidden="true" />
          {t("channel.members.remove", { name: bot().name })}
        </Button>
      </Show>
    </>
  );
  const team = (home: () => SlpcDepartment) => (
    <>
      {back(home().name)}
      <Show when={props.onOpen}>
        <Button variant="outline" size="sm" onClick={() => props.onOpen?.(home().id)}>
          <Show when={props.variant === "factory"} fallback={<MessageSquare aria-hidden="true" />}>
            <ExternalLink aria-hidden="true" />
          </Show>
          {props.variant === "factory"
            ? t("factoryDiagram.room.open", { name: home().name })
            : t("dashboard.doc.openChatShort")}
        </Button>
      </Show>
      {connect(home().id, null, home().name)}
      {workflowList(() => ({ channelId: home().id, agentId: null }))}
      <Show when={props.variant === "factory"}>
        <h2>{t("factoryDiagram.bot.list")}</h2>
        <Show when={home().memberIds.length === 0}>
          <p class="slpc-muted">{t("factoryDiagram.room.empty")}</p>
        </Show>
        <ul class="slpc-org-bots">
          <For each={props.agents.filter((entry) => home().memberIds.includes(entry.id))} keyed={(entry) => entry.id}>
            {(entry) => (
              <li>
                <Button
                  variant="ghost"
                  class="slpc-org-bot"
                  onClick={() => props.onSelect({ channelId: home().id, agentId: entry().id })}
                >
                  <AgentAvatar agent={entry()} class="slpc-org-avatar" motion="hover" />
                  <span class="slpc-org-name">{entry().name}</span>
                  <span class="slpc-org-bot-note">
                    <Show when={roleIn(home(), entry().id)}>{(role) => <span>{t(ROLE_KEY[role()])}</span>}</Show>
                    {props.seatStatus?.(home().id, entry().id)}
                  </span>
                </Button>
              </li>
            )}
          </For>
        </ul>
      </Show>
      <Show when={props.onSetMember}>
        <NativeSelect
          aria-label={t("channel.members.add")}
          value=""
          disabled={props.busy === true}
          onChange={(event) => {
            const agentId = event.currentTarget.value;
            event.currentTarget.value = "";
            if (agentId !== "") props.onSetMember?.(home().id, agentId, true);
          }}
        >
          <option value="">{t("channel.members.add")}</option>
          <For each={props.agents.filter((entry) => !home().memberIds.includes(entry.id))}>
            {(entry) => <option value={entry.id}>{entry.name}</option>}
          </For>
        </NativeSelect>
      </Show>
    </>
  );
  return (
    <aside class="slpc-org-panel" aria-label={t("slpcBoard.org.panel")}>
      <Switch fallback={overview()}>
        <Match when={typeof props.selection === "string" && props.selection}>{(role) => company(role)}</Match>
        <Match when={flow()}>{(workflow) => workflowDetail(workflow)}</Match>
        <Match when={department() && agent()}>
          {(bot) => <Show when={department()}>{(home) => seat(home, bot)}</Show>}
        </Match>
        <Match when={picked()?.agentId === null && department()}>{(home) => team(home)}</Match>
      </Switch>
      <Show when={removing()} keyed>
        {(target) => (
          <ConfirmDialog
            open
            tone="default"
            title={t("slpcBoard.members.removeTitle", { name: target.name })}
            description={<p>{t("slpcBoard.members.removeWarning")}</p>}
            confirmLabel={t("slpcBoard.plan.remove")}
            cancelLabel={t("common.cancel")}
            onCancel={() => setRemoving(null)}
            onConfirm={() => {
              props.onSetMember?.(target.channelId, target.agentId, false);
              setRemoving(null);
              props.onSelect(null);
            }}
          />
        )}
      </Show>
      <Show when={removingFlow()} keyed>
        {(workflow) => (
          <ConfirmDialog
            open
            tone="destructive"
            title={t("workflow.canvas.deleteConfirm.title", { name: workflow.title })}
            description={<p>{t("workflow.canvas.deleteConfirm.body")}</p>}
            confirmLabel={t("workflow.canvas.switcher.delete")}
            cancelLabel={t("common.cancel")}
            onCancel={() => setRemovingFlow(null)}
            onConfirm={() => {
              props.onRemoveWorkflow?.(workflow.id);
              setRemovingFlow(null);
              props.onSelect(null);
            }}
          />
        )}
      </Show>
    </aside>
  );
}
