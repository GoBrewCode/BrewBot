import type { SlpcOverview } from "@brewbot/contracts/ipc";
import { SlpcHarnessBlock } from "@brewbot/ui/features/slpc-team/SlpcHarnessBlock";
import type { Meta, StoryObj } from "storybook-solidjs-vite";

const COUNTS: SlpcOverview = {
  stateCounts: { New: 4, Accepted: 2, Active: 3, Resolved: 1, Closed: 9, Blocked: 0, Removed: 0 },
  pendingApproval: 2,
  supervisorAgentId: null,
  chiefAgentId: null,
  departments: [],
  leaders: [],
};
const NOOP = () => undefined;

const meta = {
  title: "SLPC/Dashboard block",
  parameters: { layout: "fullscreen" },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const HarnessBlockData: Story = {
  render: () => <SlpcHarnessBlock status="ready" overview={COUNTS} onRetry={NOOP} onOpen={NOOP} onNewChannel={NOOP} />,
};
export const HarnessBlockEmpty: Story = {
  render: () => (
    <SlpcHarnessBlock
      status="ready"
      overview={{
        stateCounts: { ...COUNTS.stateCounts, New: 0, Accepted: 0, Active: 0, Resolved: 0, Closed: 0 },
        pendingApproval: 0,
        supervisorAgentId: null,
        chiefAgentId: null,
        departments: [],
        leaders: [],
      }}
      onRetry={NOOP}
      onOpen={NOOP}
      onNewChannel={NOOP}
    />
  ),
};
export const HarnessBlockError: Story = {
  render: () => <SlpcHarnessBlock status="error" overview={null} onRetry={NOOP} onOpen={NOOP} onNewChannel={NOOP} />,
};
export const HarnessBlockHundredItems: Story = {
  render: () => (
    <SlpcHarnessBlock
      status="ready"
      overview={{
        stateCounts: { ...COUNTS.stateCounts, New: 100, Active: 100, Closed: 100 },
        pendingApproval: 100,
        supervisorAgentId: null,
        chiefAgentId: null,
        departments: [],
        leaders: [],
      }}
      onRetry={NOOP}
      onOpen={NOOP}
      onNewChannel={NOOP}
    />
  ),
};
