import {
  type AgentTasksSnapshot,
  type ChannelDraft,
  missingSlpcRoles,
  type SlpcCompanyRole,
  type SlpcConcurrency,
  type SlpcListItem,
  type SlpcNewGoalInput,
  type SlpcState,
  type SlpcWorkItem,
} from "@brewbot/contracts/ipc";
import { Button } from "@brewbot/ui";
import { SlpcBoardView, type SlpcBoardViewProps } from "@brewbot/ui/features/slpc-board/SlpcBoardView";
import { SlpcChannelTeam } from "@brewbot/ui/features/slpc-board/SlpcChannelTeam";
import { SlpcDeleteDialog } from "@brewbot/ui/features/slpc-board/SlpcDeleteDialog";
import { SlpcFactory } from "@brewbot/ui/features/slpc-board/SlpcFactory";
import { SlpcFactoryMetrics } from "@brewbot/ui/features/slpc-board/SlpcFactoryMetrics";
import { SlpcIntakeDialog } from "@brewbot/ui/features/slpc-board/SlpcIntakeDialog";
import { type SlpcCompanyGoal, SlpcNewGoalDialog } from "@brewbot/ui/features/slpc-board/SlpcNewGoalDialog";
import { SlpcOrgChart, slpcCompanyHolder } from "@brewbot/ui/features/slpc-board/SlpcOrgChart";
import { SlpcOrgConnectDialog, type SlpcSeatChoice } from "@brewbot/ui/features/slpc-board/SlpcOrgConnectDialog";
import { SlpcProjectCards } from "@brewbot/ui/features/slpc-board/SlpcProjectCards";
import { SlpcQueuePanel, type SlpcQueueRow } from "@brewbot/ui/features/slpc-board/SlpcQueuePanel";
import { SlpcSheet } from "@brewbot/ui/features/slpc-board/SlpcSheet";
import {
  approveEntries,
  awaitsApproval,
  EMPTY_SLPC_FILTER,
  SLPC_START_STATE,
  type SlpcBoardAgent,
  type SlpcBoardFilter,
  type SlpcGroupChoice,
  type SlpcViewMode,
  visibleBoardColumns,
} from "@brewbot/ui/features/slpc-board/slpc-board-model";
import type { FactoryBotStatuses } from "@brewbot/ui/features/slpc-board/slpc-factory";
import type { SlpcOrgSpot } from "@brewbot/ui/features/slpc-board/slpc-org-drag";
import type { SlpcHarnessFilter } from "@brewbot/ui/features/slpc-team/SlpcHarnessBlock";
import { useText } from "@brewbot/ui/text";
import { createEffect, createMemo, createSignal, For, onCleanup, Show, untrack } from "solid-js";
import { setToonStageOpen, useToonStageOpen } from "../../preferences/toon-stage-preference";
import { useAgentTasks } from "../agent-tasks/agent-tasks-context";
import { toggleChannelMember } from "../channels/channels-draft";
import { SlpcPlanPanel } from "./SlpcPlanPanel";
import { createSlpcBoardColumns } from "./slpc-board-columns";
import { createSlpcBoardController } from "./slpc-board-controller";
import type { SlpcBoardHost } from "./slpc-board-port";
import { readSlpcBoardView, writeSlpcBoardView } from "./slpc-board-view";
import { createSlpcChannelRoles } from "./slpc-channel-roles";
import { defaultChief, slpcCompanyGoalMessage } from "./slpc-company";
import { createFactoryClock, createSlpcFactoryDetails } from "./slpc-factory-details";
import { createSlpcOrgChart } from "./slpc-org-chart";
import { readOrgLayout, writeOrgLayout } from "./slpc-org-layout";
import { createSlpcOrgLinks, type SlpcOrgWorkflowHost } from "./slpc-org-links";

export interface SlpcBoardScreenProps {
  host: SlpcBoardHost;
  agents: readonly SlpcBoardAgent[];
  groups?: readonly SlpcGroupChoice[];
  onOpenGroup?: (channelId: string) => void;
  onOpenProject?: (channelId: string) => void;
  onOpenTask?: (channelId: string, rootTaskId: string) => void;
  onNewChannel?: () => void;
  onNewDepartment?: () => void;
  onMessageAgent?: (agentId: string, text: string) => Promise<void>;
  onCreateBot?: (role: SlpcCompanyRole) => Promise<string>;
  onCompleteTeam?: (channelId: string) => Promise<void>;
  onResumeTask?: (channelId: string, taskId: string) => Promise<void>;
  onEditChannel?: (channelId: string, edit: (draft: ChannelDraft) => void) => Promise<boolean>;
  initialFilter?: SlpcHarnessFilter | null;
  channelId?: string | null;
  office?: boolean;
  workflowHost?: SlpcOrgWorkflowHost;
  onOpenWorkflow?: (workflowId: string) => void;
  botStatuses?: () => FactoryBotStatuses;
}

async function countSubItems(host: SlpcBoardHost, itemId: number) {
  let count = 0;
  let level = [itemId];
  while (level.length > 0) {
    const next: number[] = [];
    for (const id of level) {
      for (const child of (await host.item(id))?.children ?? []) {
        count += 1;
        next.push(child.id);
      }
    }
    level = next;
  }
  return count;
}

async function readyGroups(host: SlpcBoardHost, groups: readonly SlpcGroupChoice[]): Promise<SlpcGroupChoice[]> {
  const roles = await Promise.all(
    groups.map((group) =>
      host.roles(group.id).then(
        (list) => (missingSlpcRoles(list).length === 0 ? group : null),
        () => null,
      ),
    ),
  );
  return roles.filter((group): group is SlpcGroupChoice => group !== null);
}

/** Reads each bot's live task snapshot; the AgentTasks provider is above every page that renders this. */
function SlpcMetricsWithTasks(props: { items: readonly SlpcListItem[]; agents: readonly SlpcBoardAgent[] }) {
  const agentTasks = useAgentTasks();
  return createMemo(() => {
    const snapshots: Record<string, AgentTasksSnapshot | undefined> = {};
    for (const agent of props.agents) snapshots[agent.id] = agentTasks.snapshot(agent.id);
    return <SlpcFactoryMetrics items={props.items} agents={props.agents} botSnapshots={snapshots} />;
  })();
}

export function SlpcBoardScreen(props: SlpcBoardScreenProps) {
  const { t, errorMessage } = useText();
  const scopedFilter = (filter: SlpcBoardFilter): SlpcBoardFilter => ({
    ...filter,
    channelId: props.channelId ?? null,
  });
  const board = createSlpcBoardController(
    props.host,
    untrack(() =>
      scopedFilter({
        ...EMPTY_SLPC_FILTER,
        state: props.initialFilter?.state ?? null,
        approval: props.initialFilter?.approval === "pending",
      }),
    ),
  );
  const [intakeOpen, setIntakeOpen] = createSignal(false);
  const [queueRevision, setQueueRevision] = createSignal(0);
  const [queue, setQueue] = createSignal<SlpcConcurrency | null>(null);
  let queueLoad = 0;
  createEffect(
    () => ({ channelId: props.channelId, revision: queueRevision() }),
    ({ channelId }) => {
      const load = ++queueLoad;
      if (!channelId) {
        setQueue(null);
        return;
      }
      void props.host.concurrency(channelId).then(
        (value) => load === queueLoad && setQueue(value),
        () => load === queueLoad && setQueue(null),
      );
    },
  );
  onCleanup(props.host.onChanged(() => setQueueRevision((revision) => revision + 1)));
  const queueRows = (entries: readonly { itemId: number; position: number; reason: SlpcQueueRow["reason"] }[]) =>
    entries.map((entry) => ({
      itemId: entry.itemId,
      title: board.items().find((item) => item.id === entry.itemId)?.title ?? `#${entry.itemId}`,
      position: entry.position,
      reason: entry.reason,
    }));
  const [goalGroups, setGoalGroups] = createSignal<SlpcGroupChoice[] | null>(null);
  const [goalChief, setGoalChief] = createSignal<string | null>(null);
  const [goalBusy, setGoalBusy] = createSignal(false);
  const [goalError, setGoalError] = createSignal<unknown>();
  const [goalStatus, setGoalStatus] = createSignal<string | null>(null);
  const [completing, setCompleting] = createSignal(false);
  const [teamError, setTeamError] = createSignal<unknown>();
  const [approvalError, setApprovalError] = createSignal<unknown>();
  const [view, setViewValue] = createSignal<SlpcViewMode>(readSlpcBoardView());
  const [deleteTarget, setDeleteTarget] = createSignal<Pick<SlpcWorkItem, "id" | "title"> | null>(null);
  const [subItems, setSubItems] = createSignal<number | null>(null);
  const [deleteBusy, setDeleteBusy] = createSignal(false);
  const [deleteError, setDeleteError] = createSignal<unknown>();
  const [dropError, setDropError] = createSignal<unknown>();
  const [resumeError, setResumeError] = createSignal<unknown>();
  const groups = () => props.groups ?? [];
  const toonStageOpen = useToonStageOpen();
  const stage = (): SlpcBoardViewProps["stage"] => ({
    open: toonStageOpen(),
    onOpenChange: setToonStageOpen,
    items: board.items(),
    agents: props.agents,
  });
  const team = createSlpcChannelRoles(
    () => props.host,
    () => board.filter().channelId ?? undefined,
  );
  const columns = createSlpcBoardColumns(
    props.host,
    () => board.filter(),
    () => view() === "board",
  );
  const org = createSlpcOrgChart({
    host: props.host,
    groups,
    agents: () => props.agents,
    active: () => props.office === true,
    join: (channelId, agentId, member = true) =>
      props.onEditChannel?.(channelId, (draft) => toggleChannelMember(draft, agentId, member)) ??
      Promise.resolve(false),
    createBot: (role) => props.onCreateBot?.(role) ?? Promise.reject(new Error("error.slpc.supervisor")),
  });
  const [orgLayout, setOrgLayout] = createSignal(readOrgLayout());
  const links = createSlpcOrgLinks({ host: props.workflowHost, active: () => props.office === true });
  const [connecting, setConnecting] = createSignal<{
    from: SlpcSeatChoice;
    to: SlpcSeatChoice | null;
  } | null>(null);
  const [connected, setConnected] = createSignal<string>();
  const seats = (): SlpcSeatChoice[] =>
    org
      .departments()
      .flatMap((department) =>
        props.agents
          .filter((agent) => department.memberIds.includes(agent.id))
          .map(({ id, name }) => ({ channelId: department.id, agentId: id, name, department: department.name })),
      );
  const seatAt = (spot: SlpcOrgSpot): SlpcSeatChoice | null => {
    const team = seats().filter((seat) => seat.channelId === spot.channelId);
    const lead = org
      .departments()
      .find((department) => department.id === spot.channelId)
      ?.roles.find((entry) => entry.role === "lead")?.agentId;
    return team.find((seat) => seat.agentId === (spot.agentId ?? lead)) ?? team[0] ?? null;
  };
  const [everyItem, setEveryItem] = createSignal(
    props.initialFilter?.state !== undefined || props.initialFilter?.approval !== undefined,
  );
  const overview = () => !props.office && !props.channelId && props.onOpenProject !== undefined && !everyItem();
  const orgError = () => (
    <Show
      when={
        org.error() !== undefined || teamError() !== undefined || (links.error() !== undefined && connecting() === null)
      }
    >
      <p class="slpc-sheet-error" role="alert">
        {errorMessage(org.error() ?? teamError() ?? links.error(), t("slpcBoard.error.title"))}
      </p>
    </Show>
  );
  onCleanup(board.dispose);
  onCleanup(columns.dispose);
  const setView = (next: SlpcViewMode) => {
    writeSlpcBoardView(next);
    setViewValue(next);
    if (next === "board") void columns.reload();
  };
  if (view() === "board") void columns.reload();
  const parents = () => board.items().map(({ id, title, type, channelId }) => ({ id, title, type, channelId }));
  const planGroups = createMemo(
    () => {
      const { approval, channelId } = board.filter();
      if (!approval) return [];
      if (channelId !== null) return [channelId];
      return [...new Set(board.items().flatMap((item) => (item.channelId === null ? [] : [item.channelId])))];
    },
    { equals: (left, right) => left.join() === right.join() },
  );
  const listItems = () =>
    planGroups().length === 0 ? board.items() : board.items().filter((item) => item.channelId === null);
  const groupName = (channelId: string) => groups().find((group) => group.id === channelId)?.name ?? channelId;

  const agentName = (agentId: string | null) => props.agents.find((agent) => agent.id === agentId)?.name;
  const companyGoalFor = (chiefId: string | null, choices: readonly SlpcGroupChoice[]) =>
    chiefId !== null && agentName(chiefId) !== undefined && props.onMessageAgent && choices.length > 1
      ? (goal: SlpcCompanyGoal) => submitCompanyGoal(chiefId, goal)
      : undefined;

  async function completeTeam(channelId: string | null): Promise<void> {
    if (channelId === null || completing()) return;
    setCompleting(true);
    setTeamError(undefined);
    try {
      await props.onCompleteTeam?.(channelId);
      setGoalStatus(null);
    } catch (caught) {
      setTeamError(caught);
    } finally {
      setCompleting(false);
    }
  }

  async function openGoal(): Promise<void> {
    setGoalError(undefined);
    setGoalStatus(null);
    const [ready, overview] = await Promise.all([
      readyGroups(props.host, groups()),
      props.host.overview().catch(() => null),
    ]);
    setGoalChief(overview?.chiefAgentId ?? null);
    const channelId = board.filter().channelId;
    if (channelId !== null && !ready.some((group) => group.id === channelId)) {
      setGoalStatus(t("error.slpc.team"));
      return;
    }
    if (ready.length === 0) {
      setGoalStatus(t("slpcBoard.goal.noTeam"));
      return;
    }
    setGoalGroups(ready);
  }

  async function submitGoal(input: SlpcNewGoalInput): Promise<void> {
    setGoalBusy(true);
    setGoalError(undefined);
    try {
      await props.host.newGoal(input);
      setGoalGroups(null);
      setGoalStatus(t("slpcBoard.goal.splitting", { title: input.title }));
      void board.reload();
    } catch (caught) {
      setGoalError(caught);
    } finally {
      setGoalBusy(false);
    }
  }

  async function submitCompanyGoal(chiefId: string, goal: SlpcCompanyGoal): Promise<void> {
    setGoalBusy(true);
    setGoalError(undefined);
    try {
      await props.onMessageAgent?.(chiefId, slpcCompanyGoalMessage(goal, goalGroups() ?? []));
      setGoalGroups(null);
      setGoalStatus(t("slpcBoard.goal.sentChief", { title: goal.title, name: agentName(chiefId) ?? "" }));
    } catch (caught) {
      setGoalError(caught);
    } finally {
      setGoalBusy(false);
    }
  }

  async function approveOne(item: SlpcWorkItem): Promise<void> {
    if (item.channelId === null) return;
    setApprovalError(undefined);
    try {
      const result = await props.host.approve({ channelId: item.channelId, items: approveEntries([item]) });
      const outcome = result.items[0];
      if (outcome && !outcome.approved) setApprovalError(new Error(outcome.error ?? "error.slpc.approval"));
      void board.reload();
    } catch (caught) {
      setApprovalError(caught);
    }
  }

  const factoryChannel = createMemo(() => {
    const channelId = board.filter().channelId;
    return channelId !== null && team.loaded() ? channelId : null;
  });
  const factoryItems = createMemo(() => {
    const channelId = factoryChannel();
    return channelId === null ? null : board.items().filter((item) => item.channelId === channelId);
  });
  const factoryDetails = createSlpcFactoryDetails(() => props.host, factoryItems);
  const clock = createFactoryClock();
  const factory = createMemo(() => {
    const channelId = factoryChannel();
    if (channelId === null) return undefined;
    const group = () => groups().find((candidate) => candidate.id === channelId);
    return (
      <SlpcFactory
        title={groupName(channelId)}
        goal={group()?.title ?? null}
        rules={
          group()
            ?.instructions?.split("\n")
            .filter((rule) => rule.trim() !== "") ?? []
        }
        items={factoryItems() ?? []}
        details={factoryDetails()}
        agents={props.agents}
        roles={team.roles()}
        memberIds={group()?.memberIds}
        botStatuses={props.botStatuses?.()}
        now={clock()}
        busy={board.busy()}
        onSelectItem={(id) => board.select(id)}
        onApproveAll={() => void approveAllShown()}
        onOpenBot={() => props.onOpenGroup?.(channelId)}
      />
    );
  });

  /** One metric screen per channel; each bot's live agent tasks feed the concurrent count. */
  const metrics = createMemo(() => {
    const channelId = board.filter().channelId;
    if (channelId === null) return undefined;
    return <SlpcMetricsWithTasks items={board.items()} agents={props.agents} />;
  });

  async function approveAllShown(): Promise<void> {
    const channelId = board.filter().channelId;
    if (channelId === null) return;
    const pending = board.items().filter((item) => item.channelId === channelId && awaitsApproval(item));
    if (pending.length === 0) return;
    setApprovalError(undefined);
    try {
      const result = await props.host.approve({ channelId, items: approveEntries(pending) });
      const refused = result.items.filter((outcome) => !outcome.approved);
      if (refused.length > 0) {
        setApprovalError(new Error(refused[0]?.error ?? "error.slpc.approval"));
      }
      void board.reload();
    } catch (caught) {
      setApprovalError(caught);
    }
  }

  function moveItem(item: SlpcListItem, state: SlpcState): void {
    void columns.move(item, state, () =>
      awaitsApproval(item) && state === SLPC_START_STATE
        ? approveForMove(item)
        : props.host.apply({ kind: "transition", itemId: item.id, state }).then(() => undefined),
    );
  }

  async function approveForMove(item: SlpcWorkItem): Promise<void> {
    if (item.channelId === null) throw new Error("error.slpc.invalid");
    const result = await props.host.approve({ channelId: item.channelId, items: approveEntries([item]) });
    const outcome = result.items[0];
    if (outcome !== undefined && !outcome.approved) throw new Error(outcome.error ?? "error.slpc.approval");
  }

  async function dropItem(item: SlpcListItem): Promise<void> {
    setDropError(undefined);
    try {
      await props.host.dropItem(item.id);
      if (board.selected() === item.id) board.select(item.id);
      void board.reload();
      void columns.reload();
    } catch (caught) {
      setDropError(caught);
    }
  }

  async function resumeItem(taskId: string): Promise<void> {
    const item = board.detail()?.item;
    if (item?.channelId === null || item === undefined) return;
    setResumeError(undefined);
    try {
      await props.onResumeTask?.(item.channelId, taskId);
      board.select(item.id);
      void board.reload();
      void columns.reload();
    } catch (caught) {
      setResumeError(caught);
    }
  }

  async function openDelete(item: Pick<SlpcWorkItem, "id" | "title">): Promise<void> {
    setDeleteError(undefined);
    setSubItems(null);
    setDeleteTarget(item);
    try {
      const count = await countSubItems(props.host, item.id);
      if (deleteTarget()?.id === item.id) setSubItems(count);
    } catch (caught) {
      if (deleteTarget()?.id === item.id) setDeleteError(caught);
    }
  }

  async function confirmDelete(): Promise<void> {
    const target = deleteTarget();
    if (target === null || deleteBusy()) return;
    setDeleteBusy(true);
    setDeleteError(undefined);
    try {
      await props.host.deleteItem(target.id);
      setDeleteTarget(null);
      if (board.selected() === target.id) board.select(null);
      void board.reload();
      void columns.reload();
    } catch (caught) {
      setDeleteError(caught);
    } finally {
      setDeleteBusy(false);
    }
  }

  return (
    <div class="slpc-board-window-page">
      <SlpcBoardView
        stateCounts={board.stateCounts()}
        pendingApproval={board.pendingApproval()}
        items={listItems()}
        total={board.total()}
        page={board.page()}
        filter={board.filter()}
        agents={props.agents}
        groups={groups()}
        parents={parents()}
        stage={stage()}
        status={board.status()}
        error={board.error()}
        onRetry={() => void board.retry()}
        view={factoryChannel() === null ? view() : "board"}
        onViewChange={setView}
        metrics={metrics()}
        factory={factory()}
        columns={visibleBoardColumns(columns.columns())}
        boardError={columns.error()}
        onLoadMore={(state) => void columns.loadMore(state)}
        onMove={moveItem}
        onDrop={(item) => void dropItem(item)}
        onDelete={(item) => void openDelete(item)}
        onFilterChange={(next) => {
          board.setFilter(scopedFilter(next));
          void columns.reload();
        }}
        onPage={board.setPage}
        onSelectItem={(id) => board.select(id)}
        onNewRequest={() => setIntakeOpen(true)}
        onNewChannel={props.onNewChannel}
        team={
          board.filter().channelId === null || !team.loaded() ? undefined : (
            <SlpcChannelTeam
              roles={team.roles()}
              agents={props.agents}
              busy={completing()}
              onComplete={props.onCompleteTeam && (() => void completeTeam(board.filter().channelId))}
            />
          )
        }
        orgChart={
          <>
            {orgError()}
            <Show when={org.loaded()}>
              <SlpcOrgChart
                departments={org.departments()}
                chiefId={slpcCompanyHolder(org.departments(), "chief") ?? defaultChief(props.agents)?.id ?? null}
                agents={props.agents}
                busy={org.busy() || links.busy() || completing()}
                onComplete={props.onCompleteTeam && ((channelId) => void completeTeam(channelId))}
                onSetRole={(channelId, agentId, role) => void org.setRole(channelId, agentId, role)}
                onSetCompany={(role, agentId) => void org.setCompany(role, agentId)}
                onSetMember={(channelId, agentId, member) => void org.setMember(channelId, agentId, member)}
                positions={orgLayout()}
                onPositions={(positions) => {
                  writeOrgLayout(positions);
                  setOrgLayout(positions);
                }}
                onNewDepartment={props.onNewDepartment}
                onOpen={props.onOpenProject}
                workflows={links.workflows()}
                onConnect={
                  props.workflowHost === undefined
                    ? undefined
                    : (source, target) => {
                        const from = seatAt(source);
                        if (!from) return;
                        links.clearError();
                        setConnecting({ from, to: target ? seatAt(target) : null });
                      }
                }
                openWorkflowId={connected()}
                onRunWorkflow={(workflowId, task) => void links.run(workflowId, task)}
                onRemoveWorkflow={(workflowId) => void links.remove(workflowId)}
                onStopWorkflow={(workflowId) => void links.stop(workflowId)}
                onOpenWorkflow={props.onOpenWorkflow}
              />
            </Show>
            <Show when={connecting()} keyed>
              {(connection) => (
                <SlpcOrgConnectDialog
                  seats={seats()}
                  from={connection.from}
                  to={connection.to}
                  extendsTitle={(seat) => links.endingAt(seat)?.title ?? null}
                  busy={links.busy()}
                  error={links.error()}
                  onClose={() => {
                    links.clearError();
                    setConnecting(null);
                  }}
                  onSubmit={(input) =>
                    void links.connect(input).then((workflowId) => {
                      if (workflowId === undefined) return;
                      setConnected(workflowId);
                      setConnecting(null);
                    })
                  }
                />
              )}
            </Show>
          </>
        }
        title={props.office ? t("app.rail.office") : props.channelId ? groupName(props.channelId) : undefined}
        orgOpen={props.office}
        projects={
          overview() ? (
            <SlpcProjectCards
              projects={groups().filter((group) => group.memberIds !== undefined)}
              counts={board.departments()}
              agents={props.agents}
              onOpen={(channelId) => props.onOpenProject?.(channelId)}
              onNew={props.onNewChannel}
            />
          ) : undefined
        }
        actions={
          <Show when={!props.office}>
            <Show when={overview() && board.total() > 0}>
              <Button variant="ghost" size="sm" onClick={() => setEveryItem(true)}>
                {t("slpcBoard.projects.everyItem")}
              </Button>
            </Show>
            <Button size="sm" onClick={() => void openGoal()}>
              {t("slpcBoard.goal.new")}
            </Button>
            <Button variant="outline" size="sm" onClick={() => setIntakeOpen(true)}>
              {t("slpcBoard.intake.title")}
            </Button>
          </Show>
        }
        notice={
          <>
            <Show when={queue()}>
              {(concurrency) => (
                <SlpcQueuePanel
                  running={concurrency().running}
                  limit={concurrency().limit}
                  rows={queueRows(concurrency().queue)}
                />
              )}
            </Show>
            <Show when={goalStatus()}>
              {(status) => (
                <p class="slpc-notice" role="status">
                  {status()}
                </p>
              )}
            </Show>
            <Show when={dropError() ?? teamError()}>
              <p class="slpc-sheet-error" role="alert">
                {errorMessage(dropError() ?? teamError(), t("slpcBoard.sheet.error"))}
              </p>
            </Show>
          </>
        }
        plan={
          planGroups().length > 0 && (
            <For each={planGroups()}>
              {(channelId) => (
                <SlpcPlanPanel
                  host={props.host}
                  channelId={channelId}
                  title={groupName(channelId)}
                  members={props.agents}
                />
              )}
            </For>
          )
        }
        detail={
          <Show when={board.detail()}>
            {(detail) => (
              <SlpcSheet
                detail={detail()}
                agents={props.agents}
                parents={parents()}
                groups={groups()}
                busy={board.busy()}
                error={board.actionError() ?? approvalError() ?? resumeError()}
                onClose={() => board.select(null)}
                onApply={(change) => board.apply(change)}
                onOpenGroup={props.onOpenGroup}
                onOpenTask={props.onOpenTask}
                onApprove={(item) => void approveOne(item)}
                onSelectItem={(id) => board.select(id)}
                onDelete={(item) => void openDelete(item)}
                onResume={(taskId) => void resumeItem(taskId)}
              />
            )}
          </Show>
        }
      />
      <Show when={deleteTarget()} keyed>
        {(target) => (
          <SlpcDeleteDialog
            item={target}
            subItems={subItems()}
            busy={deleteBusy()}
            error={deleteError()}
            onCancel={() => setDeleteTarget(null)}
            onConfirm={() => void confirmDelete()}
          />
        )}
      </Show>
      <Show when={intakeOpen()}>
        <SlpcIntakeDialog
          parents={parents()}
          groups={groups()}
          channelId={board.filter().channelId}
          busy={board.busy()}
          error={board.actionError()}
          onClose={() => setIntakeOpen(false)}
          onSubmit={async (change) => {
            const result = await board.apply(change);
            if (result !== null) setIntakeOpen(false);
          }}
        />
      </Show>
      <Show when={goalGroups()} keyed>
        {(choices) => (
          <SlpcNewGoalDialog
            groups={choices}
            initialChannelId={board.filter().channelId}
            busy={goalBusy()}
            error={goalError()}
            onClose={() => setGoalGroups(null)}
            onSubmit={(input) => submitGoal(input)}
            chiefName={agentName(goalChief())}
            onSubmitCompany={companyGoalFor(goalChief(), choices)}
          />
        )}
      </Show>
    </div>
  );
}
