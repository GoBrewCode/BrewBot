import { SlpcBoardView, type SlpcBoardViewProps } from "@brewbot/ui/features/slpc-board/SlpcBoardView";
import { EMPTY_SLPC_FILTER } from "@brewbot/ui/features/slpc-board/slpc-board-model";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { SLPC_DEMO_COUNTS, SLPC_DEMO_ITEMS, SLPC_EMPTY_COUNTS, SLPC_STORY_AGENTS } from "./slpc-board-fixtures";

function BoardStory(props: Partial<SlpcBoardViewProps>) {
  return (
    <div style={{ height: "100vh" }}>
      <SlpcBoardView
        stateCounts={SLPC_DEMO_COUNTS}
        items={SLPC_DEMO_ITEMS}
        total={SLPC_DEMO_ITEMS.length}
        page={1}
        filter={EMPTY_SLPC_FILTER}
        agents={SLPC_STORY_AGENTS}
        status="ready"
        onRetry={() => undefined}
        onFilterChange={() => undefined}
        onPage={() => undefined}
        onSelectItem={() => undefined}
        {...props}
      />
    </div>
  );
}

const meta = {
  title: "SLPC/Work board",
  parameters: { layout: "fullscreen" },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithData: Story = { render: () => <BoardStory /> };
export const Empty: Story = {
  render: () => <BoardStory stateCounts={SLPC_EMPTY_COUNTS} items={[]} total={0} />,
};
export const LoadError: Story = {
  render: () => (
    <BoardStory status="error" items={[]} total={0} error={new globalThis.Error("The board is not reachable.")} />
  ),
};
