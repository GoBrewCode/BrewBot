import type { SlpcOverview } from "@brewbot/contracts/ipc";
import { SlpcHarnessBlock } from "@brewbot/ui/features/slpc-team/SlpcHarnessBlock";
import { SlpcTeamDialog } from "@brewbot/ui/features/slpc-team/SlpcTeamDialog";
import {
  type SeatDrafts,
  type SlpcTeamAgentChoice,
  seatDraftsFromDefaults,
} from "@brewbot/ui/features/slpc-team/slpc-team-model";
import type { Meta, StoryObj } from "storybook-solidjs-vite";

const DEFAULTS = {
  provider: "claude" as const,
  seats: {
    supervisor: { provider: "claude" as const, model: "claude-opus-5-6" },
    lead: { provider: "claude" as const, model: "claude-opus-5-6" },
    peer: { provider: "claude" as const, model: "claude-haiku-5-5" },
    qc: { provider: "claude" as const, model: "claude-haiku-5-5" },
  },
};
const DRAFTS: SeatDrafts = seatDraftsFromDefaults(DEFAULTS);
const MODELS = [
  { provider: "claude" as const, id: "claude-opus-5-6", name: "Opus 5.6" },
  { provider: "claude" as const, id: "claude-haiku-5-5", name: "Haiku 5.5" },
];
const AGENTS: SlpcTeamAgentChoice[] = Array.from({ length: 100 }, (_, index) => ({
  id: `demo-bot-${index + 1}`,
  name: `Demo bot ${index + 1}`,
}));
const COUNTS: SlpcOverview = {
  stateCounts: { New: 4, Accepted: 2, Active: 3, Resolved: 1, Closed: 9, Blocked: 0, Removed: 0 },
  pendingApproval: 2,
};
const NOOP = () => undefined;

function DialogStory(props: { signedIn?: "claude"[]; agents?: SlpcTeamAgentChoice[]; failed?: boolean }) {
  return (
    <SlpcTeamDialog
      teamId="story-team"
      drafts={DRAFTS}
      signedIn={props.signedIn ?? ["claude"]}
      agents={props.agents ?? []}
      models={MODELS}
      pending={null}
      busy={false}
      done={props.failed ? ["bots"] : []}
      failure={props.failed ? { step: "group", code: "error.slpcTeam.step" } : null}
      errorText={props.failed ? "Creating the SLPC team stopped." : null}
      onCreate={NOOP}
      onStartOver={NOOP}
      onSignIn={NOOP}
      onClose={NOOP}
    />
  );
}

const meta = {
  title: "SLPC/Create team",
  parameters: { layout: "fullscreen" },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithData: Story = { render: () => <DialogStory /> };
export const WithHundredBots: Story = { render: () => <DialogStory agents={AGENTS} /> };
export const NoProvider: Story = { render: () => <DialogStory signedIn={[]} /> };
export const Failed: Story = { render: () => <DialogStory failed /> };

export const HarnessBlockData: Story = {
  render: () => <SlpcHarnessBlock status="ready" overview={COUNTS} onRetry={NOOP} onOpen={NOOP} onCreateTeam={NOOP} />,
};
export const HarnessBlockEmpty: Story = {
  render: () => (
    <SlpcHarnessBlock
      status="ready"
      overview={{
        stateCounts: { ...COUNTS.stateCounts, New: 0, Accepted: 0, Active: 0, Resolved: 0, Closed: 0 },
        pendingApproval: 0,
      }}
      onRetry={NOOP}
      onOpen={NOOP}
      onCreateTeam={NOOP}
    />
  ),
};
export const HarnessBlockError: Story = {
  render: () => <SlpcHarnessBlock status="error" overview={null} onRetry={NOOP} onOpen={NOOP} onCreateTeam={NOOP} />,
};
export const HarnessBlockHundredItems: Story = {
  render: () => (
    <SlpcHarnessBlock
      status="ready"
      overview={{ stateCounts: { ...COUNTS.stateCounts, New: 100, Active: 100, Closed: 100 }, pendingApproval: 100 }}
      onRetry={NOOP}
      onOpen={NOOP}
      onCreateTeam={NOOP}
    />
  ),
};
