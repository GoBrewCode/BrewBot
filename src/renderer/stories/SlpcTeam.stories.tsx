import type { SlpcOverview, SlpcTeamPending, SlpcTeamStep } from "@brewbot/contracts/ipc";
import { SlpcHarnessBlock } from "@brewbot/ui/features/slpc-team/SlpcHarnessBlock";
import { SlpcTeamDialog } from "@brewbot/ui/features/slpc-team/SlpcTeamDialog";
import {
  type SeatDrafts,
  type SlpcTeamAgentChoice,
  seatDraftsFromDefaults,
} from "@brewbot/ui/features/slpc-team/slpc-team-model";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { STORY_AGENT_STATUS, STORY_MODELS } from "./fixtures";

const DEFAULTS = {
  provider: "codex" as const,
  seats: {
    supervisor: { provider: "codex" as const, model: "gpt-6.3-astra" },
    lead: { provider: "codex" as const, model: "gpt-6.3-astra" },
    peer: { provider: "codex" as const, model: "gpt-6-luna" },
    qc: { provider: "codex" as const, model: "gpt-6-luna" },
  },
};
const DRAFTS: SeatDrafts = seatDraftsFromDefaults(DEFAULTS);
const NO_PROVIDER_STATUS = { ...STORY_AGENT_STATUS, providers: [] };
const AGENTS: SlpcTeamAgentChoice[] = Array.from({ length: 100 }, (_, index) => ({
  id: `demo-bot-${index + 1}`,
  name: `Demo bot ${index + 1}`,
}));
const RESTART_PENDING: SlpcTeamPending = {
  teamId: "story-team-restart",
  name: "Demo team",
  goal: "Demo goal",
  seats: {
    supervisor: { provider: "codex", model: "gpt-6.3-astra" },
    lead: { agentId: "demo-bot-7" },
    peer: { provider: "codex", model: "gpt-6-luna" },
    qc: { provider: "codex", model: "gpt-6-luna" },
  },
  done: ["bots"],
};
const COUNTS: SlpcOverview = {
  stateCounts: { New: 4, Accepted: 2, Active: 3, Resolved: 1, Closed: 9, Blocked: 0, Removed: 0 },
  pendingApproval: 2,
};
const NOOP = () => undefined;

interface DialogStoryProps {
  agents?: SlpcTeamAgentChoice[];
  noProvider?: boolean;
  failed?: boolean;
  running?: boolean;
  pending?: SlpcTeamPending | null;
  loadFailed?: boolean;
}

function DialogStory(props: DialogStoryProps) {
  const status = props.noProvider ? NO_PROVIDER_STATUS : STORY_AGENT_STATUS;
  const signedIn = (status.providers ?? [])
    .filter((provider) => provider.state === "available")
    .map((provider) => provider.id);
  const done: SlpcTeamStep[] = props.running ? ["bots", "group"] : props.failed ? ["bots"] : [];
  return (
    <SlpcTeamDialog
      teamId="story-team"
      drafts={DRAFTS}
      signedIn={signedIn}
      agents={props.agents ?? []}
      modelOptions={STORY_MODELS}
      agentStatus={status}
      pending={props.pending ?? null}
      busy={props.running ?? false}
      done={done}
      failure={props.failed ? { step: "group", code: "error.slpcTeam.step" } : null}
      errorText={
        props.failed
          ? "Creating the SLPC team stopped."
          : props.loadFailed
            ? "The SLPC team setup could not load. Try again."
            : null
      }
      loadFailed={props.loadFailed ?? false}
      onCreate={NOOP}
      onStartOver={NOOP}
      onRetry={NOOP}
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
export const Running: Story = { render: () => <DialogStory running /> };
export const Failed: Story = { render: () => <DialogStory failed /> };
export const NoProvider: Story = { render: () => <DialogStory noProvider /> };
export const ContinueAfterRestart: Story = {
  render: () => <DialogStory agents={AGENTS} pending={RESTART_PENDING} />,
};
export const LoadFailed: Story = { render: () => <DialogStory loadFailed /> };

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
