import type { SlpcWorkItem } from "@brewbot/contracts/ipc";
import { SlpcGroupBar } from "@brewbot/ui/features/slpc-board/SlpcGroupBar";
import { SlpcNewGoalDialog } from "@brewbot/ui/features/slpc-board/SlpcNewGoalDialog";
import { SlpcPlanToApprove, type SlpcPlanToApproveProps } from "@brewbot/ui/features/slpc-board/SlpcPlanToApprove";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { SLPC_MANY_ITEMS, SLPC_PENDING_ITEMS, SLPC_STORY_AGENTS, SLPC_STORY_GROUPS } from "./slpc-board-fixtures";

const noop = async (): Promise<void> => undefined;
const noopBoolean = async (): Promise<boolean> => true;

function PlanStory(props: Partial<SlpcPlanToApproveProps> & { items: readonly SlpcWorkItem[] }) {
  return (
    <div style={{ height: "100vh", padding: "16px" }}>
      <SlpcPlanToApprove
        title="Demo goal"
        members={SLPC_STORY_AGENTS}
        busy={false}
        rowErrors={{}}
        onEdit={noopBoolean}
        onRemove={noop}
        onApprove={noop}
        onAskForChanges={noopBoolean}
        {...props}
      />
    </div>
  );
}

const meta = {
  title: "SLPC/Plan to approve",
  parameters: { layout: "fullscreen" },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithData: Story = { render: () => <PlanStory items={SLPC_PENDING_ITEMS} /> };
export const Empty: Story = { render: () => <PlanStory items={[]} /> };
export const RefusedItem: Story = {
  render: () => (
    <PlanStory
      items={SLPC_PENDING_ITEMS}
      rowErrors={{ 11: "This work item changed after you read it. Review it again, then approve it." }}
    />
  ),
};
export const Busy: Story = { render: () => <PlanStory items={SLPC_PENDING_ITEMS} busy /> };
export const HundredItems: Story = { render: () => <PlanStory items={SLPC_MANY_ITEMS} /> };

export const NewGoalDialog: Story = {
  render: () => <SlpcNewGoalDialog groups={SLPC_STORY_GROUPS} busy={false} onClose={() => undefined} onSubmit={noop} />,
};
export const NewGoalDialogFailed: Story = {
  render: () => (
    <SlpcNewGoalDialog
      groups={SLPC_STORY_GROUPS}
      busy={false}
      error={new globalThis.Error("The goal could not be sent.")}
      onClose={() => undefined}
      onSubmit={noop}
    />
  ),
};
export const NewGoalDialogOneGroup: Story = {
  render: () => (
    <SlpcNewGoalDialog
      groups={SLPC_STORY_GROUPS}
      channelId={SLPC_STORY_GROUPS[0]?.id ?? ""}
      busy={false}
      onClose={() => undefined}
      onSubmit={noop}
    />
  ),
};

export const GroupBar: Story = {
  render: () => (
    <div style={{ padding: "16px" }}>
      <SlpcGroupBar
        pendingApproval={3}
        status="The lead is splitting the goal."
        onNewGoal={() => undefined}
        onOpenPlan={() => undefined}
      />
    </div>
  ),
};
