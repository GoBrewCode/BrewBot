import type { SlpcListItem, SlpcNewGoalInput, SlpcState, SlpcWorkItem } from "@brewbot/contracts/ipc";
import { Button } from "@brewbot/ui";
import { SlpcBoardView } from "@brewbot/ui/features/slpc-board/SlpcBoardView";
import { SlpcChannelTeam } from "@brewbot/ui/features/slpc-board/SlpcChannelTeam";
import { SlpcDeleteDialog } from "@brewbot/ui/features/slpc-board/SlpcDeleteDialog";
import { SlpcIntakeDialog } from "@brewbot/ui/features/slpc-board/SlpcIntakeDialog";
import { SlpcNewGoalDialog } from "@brewbot/ui/features/slpc-board/SlpcNewGoalDialog";
import { SlpcOrgChart, slpcSupervisorOf } from "@brewbot/ui/features/slpc-board/SlpcOrgChart";
import { SlpcSheet } from "@brewbot/ui/features/slpc-board/SlpcSheet";
import {
  approveEntries,
  awaitsApproval,
  EMPTY_SLPC_FILTER,
  SLPC_START_STATE,
  type SlpcBoardAgent,
  type SlpcGroupChoice,
  type SlpcViewMode,
  visibleBoardColumns,
} from "@brewbot/ui/features/slpc-board/slpc-board-model";
import type { SlpcHarnessFilter } from "@brewbot/ui/features/slpc-team/SlpcHarnessBlock";
import { useText } from "@brewbot/ui/text";
import { createMemo, createSignal, For, onCleanup, Show, untrack } from "solid-js";
import { SlpcPlanPanel } from "./SlpcPlanPanel";
import { createSlpcAutoAccept } from "./slpc-auto-accept";
import { createSlpcBoardColumns } from "./slpc-board-columns";
import { createSlpcBoardController } from "./slpc-board-controller";
import type { SlpcBoardHost } from "./slpc-board-port";
import { readSlpcBoardView, writeSlpcBoardView } from "./slpc-board-view";
import { createSlpcChannelRoles } from "./slpc-channel-roles";
import { createSlpcOrgChart } from "./slpc-org-chart";

export interface SlpcBoardScreenProps {
  host: SlpcBoardHost;
  agents: readonly SlpcBoardAgent[];
  groups?: readonly SlpcGroupChoice[];
  onOpenGroup?: (channelId: string) => void;
  onOpenTask?: (channelId: string, rootTaskId: string) => void;
  onNewChannel?: () => void;
  onJoinChannel?: (channelId: string, agentId: string) => Promise<boolean>;
  initialFilter?: SlpcHarnessFilter | null;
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

async function leadGroups(host: SlpcBoardHost, groups: readonly SlpcGroupChoice[]): Promise<SlpcGroupChoice[]> {
  const roles = await Promise.all(
    groups.map((group) =>
      host.roles(group.id).then(
        (list) => (list.some((entry) => entry.role === "lead") ? group : null),
        () => null,
      ),
    ),
  );
  return roles.filter((group): group is SlpcGroupChoice => group !== null);
}

export function SlpcBoardScreen(props: SlpcBoardScreenProps) {
  const { t, errorMessage } = useText();
  const board = createSlpcBoardController(
    props.host,
    untrack(() => ({
      ...EMPTY_SLPC_FILTER,
      state: props.initialFilter?.state ?? null,
      approval: props.initialFilter?.approval === "pending",
    })),
  );
  const [intakeOpen, setIntakeOpen] = createSignal(false);
  const [goalGroups, setGoalGroups] = createSignal<SlpcGroupChoice[] | null>(null);
  const [goalBusy, setGoalBusy] = createSignal(false);
  const [goalError, setGoalError] = createSignal<unknown>();
  const [goalStatus, setGoalStatus] = createSignal<string | null>(null);
  const [approvalError, setApprovalError] = createSignal<unknown>();
  const [view, setViewValue] = createSignal<SlpcViewMode>(readSlpcBoardView());
  const [deleteTarget, setDeleteTarget] = createSignal<Pick<SlpcWorkItem, "id" | "title"> | null>(null);
  const [subItems, setSubItems] = createSignal<number | null>(null);
  const [deleteBusy, setDeleteBusy] = createSignal(false);
  const [deleteError, setDeleteError] = createSignal<unknown>();
  const groups = () => props.groups ?? [];
  const team = createSlpcChannelRoles(
    () => props.host,
    () => board.filter().channelId ?? undefined,
  );
  const autoAccept = createSlpcAutoAccept(props.host, () => board.filter().channelId);
  const columns = createSlpcBoardColumns(
    props.host,
    () => board.filter(),
    () => view() === "board",
  );
  const org = createSlpcOrgChart({
    host: props.host,
    groups,
    active: () => view() === "team",
    join: (channelId, agentId) => props.onJoinChannel?.(channelId, agentId) ?? Promise.resolve(false),
  });
  const shownDepartments = () => {
    const { channelId } = board.filter();
    return org.departments().filter((department) => channelId === null || department.id === channelId);
  };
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

  async function openGoal(): Promise<void> {
    setGoalError(undefined);
    setGoalStatus(null);
    const leads = await leadGroups(props.host, groups());
    if (leads.length === 0) {
      setGoalStatus(t("slpcBoard.goal.noLead"));
      return;
    }
    const channelId = board.filter().channelId;
    if (channelId !== null && !leads.some((group) => group.id === channelId)) {
      setGoalStatus(t("slpcBoard.goal.noLeadHere"));
      return;
    }
    setGoalGroups(leads);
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
        status={board.status()}
        error={board.error()}
        onRetry={() => void board.retry()}
        view={view()}
        onViewChange={setView}
        columns={visibleBoardColumns(columns.columns())}
        boardError={columns.error()}
        onLoadMore={(state) => void columns.loadMore(state)}
        onMove={moveItem}
        onDelete={(item) => void openDelete(item)}
        onFilterChange={(next) => {
          if (next.channelId !== board.filter().channelId) {
            board.select(null);
            setGoalStatus(null);
          }
          board.setFilter(next);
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
              autoAccept={autoAccept()}
              onOpen={
                props.onOpenGroup === undefined
                  ? undefined
                  : () => {
                      const channelId = board.filter().channelId;
                      if (channelId !== null) props.onOpenGroup?.(channelId);
                    }
              }
            />
          )
        }
        orgChart={
          <>
            <Show when={org.error() !== undefined}>
              <p class="slpc-sheet-error" role="alert">
                {errorMessage(org.error(), t("slpcBoard.error.title"))}
              </p>
            </Show>
            <SlpcOrgChart
              departments={shownDepartments()}
              supervisorId={slpcSupervisorOf(org.departments())}
              agents={props.agents}
              busy={org.busy()}
              onSetRole={(channelId, agentId, role) => void org.setRole(channelId, agentId, role)}
              onSetSupervisor={(agentId) => void org.setSupervisor(agentId)}
              onOpen={props.onOpenGroup}
            />
          </>
        }
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => void openGoal()}>
              {t("slpcBoard.goal.new")}
            </Button>
            <Button variant="outline" size="sm" onClick={() => setIntakeOpen(true)}>
              {t("slpcBoard.intake.title")}
            </Button>
          </>
        }
        notice={
          <Show when={goalStatus()}>
            {(status) => (
              <p class="slpc-notice" role="status">
                {status()}
              </p>
            )}
          </Show>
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
                error={board.actionError() ?? approvalError()}
                onClose={() => board.select(null)}
                onApply={(change) => board.apply(change)}
                onOpenGroup={props.onOpenGroup}
                onOpenTask={props.onOpenTask}
                onApprove={(item) => void approveOne(item)}
                onSelectItem={(id) => board.select(id)}
                onDelete={(item) => void openDelete(item)}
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
          />
        )}
      </Show>
    </div>
  );
}
