import type {
  SlpcItemDetail,
  SlpcListItem,
  SlpcRequirement,
  SlpcReview,
  SlpcStage,
  SlpcState,
  SlpcWorkItem,
} from "@brewbot/contracts/ipc";
import { SlpcBoardView, type SlpcBoardViewProps } from "@brewbot/ui/features/slpc-board/SlpcBoardView";
import { SlpcChannelTeam } from "@brewbot/ui/features/slpc-board/SlpcChannelTeam";
import { SlpcSheet } from "@brewbot/ui/features/slpc-board/SlpcSheet";
import {
  EMPTY_SLPC_FILTER,
  SLPC_BOARD_STATES,
  type SlpcBoardColumn,
  type SlpcBoardFilter,
} from "@brewbot/ui/features/slpc-board/slpc-board-model";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import {
  SLPC_DEMO_COUNTS,
  SLPC_DEMO_ITEMS,
  SLPC_EMPTY_COUNTS,
  SLPC_FAILED_ITEM,
  SLPC_MANY_ITEMS,
  SLPC_STORY_AGENTS,
  SLPC_STORY_GROUPS,
} from "./slpc-board-fixtures";

const FILTERED: SlpcBoardFilter = { ...EMPTY_SLPC_FILTER, type: "Bug" };

function BoardStory(props: Partial<SlpcBoardViewProps>) {
  return (
    <div style={{ height: "100vh" }}>
      <SlpcBoardView
        stateCounts={SLPC_DEMO_COUNTS}
        pendingApproval={2}
        items={SLPC_DEMO_ITEMS}
        total={SLPC_DEMO_ITEMS.length}
        page={1}
        filter={EMPTY_SLPC_FILTER}
        agents={SLPC_STORY_AGENTS}
        groups={SLPC_STORY_GROUPS}
        parents={SLPC_DEMO_ITEMS.map(({ id, title, type, channelId }) => ({ id, title, type, channelId }))}
        status="ready"
        onRetry={() => undefined}
        onFilterChange={() => undefined}
        onPage={() => undefined}
        onSelectItem={() => undefined}
        onNewRequest={() => undefined}
        view="list"
        onViewChange={() => undefined}
        {...props}
      />
    </div>
  );
}

function boardColumns(items: readonly SlpcListItem[]): SlpcBoardColumn[] {
  return SLPC_BOARD_STATES.map((state) => {
    const inState = items.filter((item) => item.state === state);
    return { state, items: inState, total: inState.length, page: 1, loading: false };
  });
}

const DETAIL: SlpcItemDetail = {
  item: SLPC_FAILED_ITEM,
  activity: [],
  interventions: [],
  children: [],
  allowedNextStates: ["Blocked", "Closed"],
};

const meta = {
  title: "SLPC/Harness",
  parameters: { layout: "fullscreen" },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithData: Story = { render: () => <BoardStory /> };
export const FirstUse: Story = {
  render: () => (
    <BoardStory
      stateCounts={SLPC_EMPTY_COUNTS}
      pendingApproval={0}
      items={[]}
      total={0}
      onNewChannel={() => undefined}
    />
  ),
};
export const NoMatch: Story = {
  render: () => (
    <BoardStory stateCounts={SLPC_EMPTY_COUNTS} pendingApproval={0} items={[]} total={0} filter={FILTERED} />
  ),
};
export const LoadError: Story = {
  render: () => (
    <BoardStory status="error" items={[]} total={0} error={new globalThis.Error("The board is not reachable.")} />
  ),
};
export const Loading: Story = { render: () => <BoardStory status="loading" items={[]} total={0} /> };
export const HundredItems: Story = {
  render: () => <BoardStory items={SLPC_MANY_ITEMS} total={SLPC_MANY_ITEMS.length} page={1} />,
};
export const Board: Story = {
  render: () => (
    <BoardStory
      view="board"
      columns={boardColumns(SLPC_DEMO_ITEMS)}
      onMove={() => undefined}
      onLoadMore={() => undefined}
      onDelete={() => undefined}
    />
  ),
};
export const BoardHundredItems: Story = {
  render: () => (
    <BoardStory
      view="board"
      items={SLPC_MANY_ITEMS}
      total={SLPC_MANY_ITEMS.length}
      columns={boardColumns(SLPC_MANY_ITEMS)}
      onMove={() => undefined}
      onLoadMore={() => undefined}
      onDelete={() => undefined}
    />
  ),
};
export const WithDetail: Story = {
  render: () => (
    <BoardStory
      detail={
        <SlpcSheet
          detail={DETAIL}
          agents={SLPC_STORY_AGENTS}
          parents={[]}
          groups={SLPC_STORY_GROUPS}
          busy={false}
          onClose={() => undefined}
          onApply={() => undefined}
          onOpenGroup={() => undefined}
          onOpenTask={() => undefined}
        />
      }
    />
  ),
};

const REVIEW_REQUIREMENTS: readonly SlpcRequirement[] = [
  { id: "R-1", text: "The form saves the title", covered: true },
  { id: "R-2", text: "The error message names the field", covered: false },
  { id: "R-3", text: "The list refreshes after a save", covered: true },
];

function reviewDetail(stage: SlpcStage, state: SlpcState, review: Partial<SlpcReview> = {}): SlpcItemDetail {
  const base = SLPC_DEMO_ITEMS[1];
  if (base === undefined) throw new Error("no demo item");
  const item: SlpcWorkItem = {
    ...base,
    state,
    approvedAt: stage === "approve" ? null : base.approvedAt,
  };
  return {
    item,
    activity: [],
    interventions: [],
    children: [],
    allowedNextStates: [],
    review: { stage, round: 1, maxRounds: 3, verdict: null, requirements: REVIEW_REQUIREMENTS, ...review },
  };
}

function ReviewSheet(props: { detail: SlpcItemDetail }) {
  return (
    <BoardStory
      detail={
        <SlpcSheet
          detail={props.detail}
          agents={SLPC_STORY_AGENTS}
          parents={[]}
          groups={SLPC_STORY_GROUPS}
          busy={false}
          onClose={() => undefined}
          onApply={() => undefined}
          onOpenGroup={() => undefined}
          onOpenTask={() => undefined}
        />
      }
    />
  );
}

export const ReviewApprove: Story = { render: () => <ReviewSheet detail={reviewDetail("approve", "New")} /> };
export const ReviewWork: Story = { render: () => <ReviewSheet detail={reviewDetail("work", "Active")} /> };
export const ReviewBlocked: Story = { render: () => <ReviewSheet detail={reviewDetail("blocked", "Blocked")} /> };
export const ReviewQc: Story = { render: () => <ReviewSheet detail={reviewDetail("qc", "Active")} /> };
export const ReviewLead: Story = { render: () => <ReviewSheet detail={reviewDetail("lead", "Active")} /> };
export const ReviewDone: Story = {
  render: () => <ReviewSheet detail={reviewDetail("done", "Closed", { verdict: "pass" })} />,
};
export const ReviewRoundTwoMixed: Story = {
  render: () => <ReviewSheet detail={reviewDetail("work", "Resolved", { round: 2, verdict: "fail" })} />,
};
export const TeamWithoutQc: Story = {
  render: () => (
    <BoardStory
      filter={{ ...EMPTY_SLPC_FILTER, channelId: SLPC_STORY_GROUPS[0]?.id ?? null }}
      team={
        <SlpcChannelTeam
          roles={[
            { agentId: SLPC_STORY_AGENTS[0]?.id ?? "", role: "supervisor" },
            { agentId: SLPC_STORY_AGENTS[1]?.id ?? "", role: "lead" },
          ]}
          agents={SLPC_STORY_AGENTS}
          onOpen={() => undefined}
        />
      }
    />
  ),
};
