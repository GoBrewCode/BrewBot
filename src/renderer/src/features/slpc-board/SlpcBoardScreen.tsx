import type { SlpcNewGoalInput, SlpcWorkItem } from "@brewbot/contracts/ipc";
import { Button } from "@brewbot/ui";
import { SlpcBoardView } from "@brewbot/ui/features/slpc-board/SlpcBoardView";
import { SlpcIntakeDialog } from "@brewbot/ui/features/slpc-board/SlpcIntakeDialog";
import { SlpcNewGoalDialog } from "@brewbot/ui/features/slpc-board/SlpcNewGoalDialog";
import { SlpcSheet } from "@brewbot/ui/features/slpc-board/SlpcSheet";
import {
  approveEntries,
  EMPTY_SLPC_FILTER,
  type SlpcBoardAgent,
  type SlpcGroupChoice,
} from "@brewbot/ui/features/slpc-board/slpc-board-model";
import type { SlpcHarnessFilter } from "@brewbot/ui/features/slpc-team/SlpcHarnessBlock";
import { useText } from "@brewbot/ui/text";
import { createMemo, createSignal, For, onCleanup, Show } from "solid-js";
import { SlpcPlanPanel } from "./SlpcPlanPanel";
import { createSlpcBoardController } from "./slpc-board-controller";
import type { SlpcBoardHost } from "./slpc-board-port";

export interface SlpcBoardScreenProps {
  host: SlpcBoardHost;
  agents: readonly SlpcBoardAgent[];
  groups?: readonly SlpcGroupChoice[];
  onOpenGroup?: (channelId: string) => void;
  onOpenTask?: (channelId: string, rootTaskId: string) => void;
  onCreateTeam?: () => void;
  initialFilter?: SlpcHarnessFilter | null;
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
  const { t } = useText();
  const board = createSlpcBoardController(props.host);
  if (props.initialFilter) {
    board.setFilter({
      ...EMPTY_SLPC_FILTER,
      state: props.initialFilter.state ?? null,
      approval: props.initialFilter.approval === "pending",
    });
  }
  const [intakeOpen, setIntakeOpen] = createSignal(false);
  const [goalGroups, setGoalGroups] = createSignal<SlpcGroupChoice[] | null>(null);
  const [goalBusy, setGoalBusy] = createSignal(false);
  const [goalError, setGoalError] = createSignal<unknown>();
  const [goalStatus, setGoalStatus] = createSignal<string | null>(null);
  const [approvalError, setApprovalError] = createSignal<unknown>();
  const groups = () => props.groups ?? [];
  onCleanup(board.dispose);
  const parents = () => board.items().map(({ id, title, type }) => ({ id, title, type }));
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
        onFilterChange={board.setFilter}
        onPage={board.setPage}
        onSelectItem={(id) => board.select(id)}
        onNewRequest={() => setIntakeOpen(true)}
        onCreateTeam={props.onCreateTeam}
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
                onApply={(change) => void board.apply(change)}
                onOpenGroup={props.onOpenGroup}
                onOpenTask={props.onOpenTask}
                onApprove={(item) => void approveOne(item)}
                onSelectItem={(id) => board.select(id)}
              />
            )}
          </Show>
        }
      />
      <Show when={intakeOpen()}>
        <SlpcIntakeDialog
          parents={parents()}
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
