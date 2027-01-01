import type { ProjectActivity, ProjectSummary, SlpcListItem, SlpcWorkItem } from "@brewbot/contracts/ipc";
import { type PlanGoal, PlanSection } from "@brewbot/ui/features/factory/harness/PlanSection";
import type { SlpcPlanDetail } from "@brewbot/ui/features/slpc-board/SlpcPlanToApprove";
import { currentText } from "@brewbot/ui/text";
import { createMemo, createSignal, onCleanup, onSettled } from "solid-js";
import { useAgents } from "../../agents/agents-context";
import { useChannels } from "../../channels/channels-context";
import { desktopSlpcBoardHost } from "../../slpc-board/slpc-board-port";
import { createSlpcPlan } from "../../slpc-board/slpc-plan-controller";
import { desktopFactoryHost } from "../factory-port";
import { isOpenItem, projectItems } from "./harness-project-data";

export interface PlanSectionHostProps {
  serverId: string;
  project: ProjectSummary;
  onOpenTask: (itemId: number) => void;
  onNewGoal?: (() => void) | undefined;
}

export function PlanSectionHost(props: PlanSectionHostProps) {
  const { errorMessage, t } = currentText();
  const { agentList } = useAgents();
  const channels = useChannels();
  const slpc = desktopSlpcBoardHost(props.serverId);
  const factory = desktopFactoryHost();
  const channelId = props.project.channelId;
  const plan = createSlpcPlan(slpc, channelId);
  const [goals, setGoals] = createSignal<SlpcListItem[]>([]);
  const [activity, setActivity] = createSignal<ProjectActivity | null>(null);
  const [replanError, setReplanError] = createSignal<string | undefined>();
  let alive = true;
  let request = 0;

  async function load(): Promise<void> {
    const mine = ++request;
    try {
      const [items, current] = await Promise.all([projectItems(slpc, channelId), factory.activity({ channelId })]);
      if (!alive || mine !== request) return;
      setGoals(items.filter((item) => item.goal && isOpenItem(item)));
      setActivity(current);
    } catch {
      return;
    }
  }

  const members = () => {
    const channel = channels.state.channels.find((entry) => entry.id === channelId);
    const ids = new Set((channel?.members ?? []).map((member) => member.agentId));
    return agentList().filter((agent) => ids.has(agent.id));
  };

  const groups = createMemo((): PlanGoal[] => {
    const pending = plan.items();
    const shown = activity()?.planFailures ?? [];
    const result: PlanGoal[] = goals().map((goal) => ({
      id: goal.id,
      title: goal.title,
      items: pending.filter((item) => item.parentId === goal.id),
      failure: shown.find((entry) => entry.goalId === goal.id)?.reason ?? null,
    }));
    return result.filter((goal) => goal.items.length > 0 || goal.failure !== null);
  });

  const details = (item: SlpcWorkItem): SlpcPlanDetail | undefined => {
    const entry = activity()?.plan.find((planned) => planned.itemId === item.id);
    if (!entry) return undefined;
    return {
      difficulty: entry.difficulty,
      files: entry.files,
      waitsFor: entry.dependsOn.map((id) => {
        const found = plan.items().find((item) => item.id === id);
        return found ? `#${id} ${found.title}` : `#${id}`;
      }),
    };
  };

  async function replan(goalId: number, message: string): Promise<boolean> {
    setReplanError(undefined);
    try {
      await factory.replan({ channelId, goalId, message });
      void load();
      void plan.reload();
      return true;
    } catch (caught) {
      setReplanError(errorMessage(caught, t("factoryPlan.error")));
      return false;
    }
  }

  onSettled(() => void load());
  const stopChanged = slpc.onChanged(() => void load());
  const onFocus = () => void load();
  window.addEventListener("focus", onFocus);
  onCleanup(() => {
    alive = false;
    plan.dispose();
    stopChanged();
    window.removeEventListener("focus", onFocus);
  });

  return (
    <PlanSection
      onNewGoal={props.onNewGoal}
      goals={groups()}
      members={members()}
      details={details}
      loading={plan.loading()}
      loadError={plan.loadError() === undefined ? undefined : errorMessage(plan.loadError(), t("factoryPlan.error"))}
      busy={plan.busy()}
      rowErrors={plan.rowErrors()}
      notice={replanError() ?? plan.notice()}
      onRetry={() => void plan.reload()}
      onEdit={plan.edit}
      onRemove={plan.remove}
      onApprove={plan.approve}
      onAskForChanges={plan.askForChanges}
      onReplan={replan}
    />
  );
}
