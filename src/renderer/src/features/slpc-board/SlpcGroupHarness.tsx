import type { SlpcNewGoalInput } from "@brewbot/contracts/ipc";
import { SlpcGroupBar } from "@brewbot/ui/features/slpc-board/SlpcGroupBar";
import { SlpcNewGoalDialog } from "@brewbot/ui/features/slpc-board/SlpcNewGoalDialog";
import { SlpcPlanDialog } from "@brewbot/ui/features/slpc-board/SlpcPlanDialog";
import type { SlpcBoardAgent } from "@brewbot/ui/features/slpc-board/slpc-board-model";
import { useText } from "@brewbot/ui/text";
import { createSignal, onCleanup, Show } from "solid-js";
import { SlpcPlanPanel } from "./SlpcPlanPanel";
import { createSlpcAutoAccept } from "./slpc-auto-accept";
import type { SlpcBoardHost } from "./slpc-board-port";
import { useActiveHarnessHost } from "./slpc-harness-access";

export function SlpcGroupHarness(props: {
  channelId: string;
  channelName: string;
  members: readonly SlpcBoardAgent[];
}) {
  const host = useActiveHarnessHost();
  return (
    <Show when={host()} keyed>
      {(current) => (
        <GroupHarnessBar
          host={current}
          channelId={props.channelId}
          channelName={props.channelName}
          members={props.members}
        />
      )}
    </Show>
  );
}

function GroupHarnessBar(props: {
  host: SlpcBoardHost;
  channelId: string;
  channelName: string;
  members: readonly SlpcBoardAgent[];
}) {
  const { t } = useText();
  const [hasLead, setHasLead] = createSignal(false);
  const [pending, setPending] = createSignal(0);
  const [status, setStatus] = createSignal<string | null>(null);
  const [goalOpen, setGoalOpen] = createSignal(false);
  const [planOpen, setPlanOpen] = createSignal(false);
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal<unknown>();
  const autoAccept = createSlpcAutoAccept(props.host, () => props.channelId);
  let disposed = false;
  function refresh(): void {
    props.host.roles(props.channelId).then(
      (list) => {
        if (!disposed) setHasLead(list.some((entry) => entry.role === "lead"));
      },
      () => undefined,
    );
    props.host.items({ filter: { channelId: props.channelId, approval: "pending" }, page: 1 }).then(
      (page) => {
        if (disposed) return;
        setPending(page.total);
        if (page.total > 0) setStatus(null);
      },
      () => undefined,
    );
  }
  refresh();
  const stopListening = props.host.onChanged(refresh);
  onCleanup(() => {
    disposed = true;
    stopListening();
  });

  async function submitGoal(input: SlpcNewGoalInput): Promise<void> {
    setBusy(true);
    setError(undefined);
    try {
      await props.host.newGoal(input);
      setGoalOpen(false);
      setStatus(t("slpcBoard.goal.splitting", { title: input.title }));
      refresh();
    } catch (caught) {
      setError(caught);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Show when={hasLead()}>
      <SlpcGroupBar
        pendingApproval={pending()}
        status={status()}
        autoAccept={autoAccept()}
        onNewGoal={() => setGoalOpen(true)}
        onOpenPlan={() => setPlanOpen(true)}
      />
      <Show when={goalOpen()}>
        <SlpcNewGoalDialog
          groups={[{ id: props.channelId, name: props.channelName }]}
          channelId={props.channelId}
          busy={busy()}
          error={error()}
          onClose={() => setGoalOpen(false)}
          onSubmit={submitGoal}
        />
      </Show>
      <Show when={planOpen()}>
        <SlpcPlanDialog title={t("slpcBoard.plan.title")} onClose={() => setPlanOpen(false)}>
          <SlpcPlanPanel
            host={props.host}
            channelId={props.channelId}
            title={props.channelName}
            members={props.members}
          />
        </SlpcPlanDialog>
      </Show>
    </Show>
  );
}
