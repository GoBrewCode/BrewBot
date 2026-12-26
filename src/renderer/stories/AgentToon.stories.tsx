import type { SlpcRole } from "@brewbot/contracts/ipc";
import { AgentToon } from "@brewbot/ui/features/agents/AgentToon";
import { type SlpcStageMember, SlpcTeamStage } from "@brewbot/ui/features/slpc-board/SlpcTeamStage";
import { createSignal } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { STORY_AGENTS } from "./fixtures";

const meta = {
  title: "Agents/AgentToon",
  parameters: { layout: "padded", a11y: { test: "error" } },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const MEMBERS = STORY_AGENTS.slice(0, 6);
const ROLES: readonly SlpcRole[] = ["supervisor", "lead", "peer", "peer", "qc", "qc"];

/** Each size the lists use, with one idle and one working figure. */
export const Sizes: Story = {
  render: () => (
    <div style={{ display: "flex", "align-items": "flex-end", gap: "32px" }}>
      {(["sm", "md", "lg"] as const).map((size) => (
        <AgentToon agent={MEMBERS[0]} seed="chief" size={size} />
      ))}
      <AgentToon agent={MEMBERS[1]} seed="research" size="md" working />
    </div>
  ),
};

/** A figure at rest and one that bounces and waves while its agent is working. */
export const WorkingAndIdle: Story = {
  render: () => (
    <div style={{ display: "flex", "align-items": "flex-end", gap: "32px" }}>
      <AgentToon agent={MEMBERS[2]} seed="idle" size="md" />
      <AgentToon agent={MEMBERS[2]} seed="working" size="md" working />
    </div>
  ),
};

function TeamStage(props: { initial: boolean }) {
  const [open, setOpen] = createSignal(props.initial);
  const members: SlpcStageMember[] = MEMBERS.map((agent, index) => ({
    agent,
    role: ROLES[index] ?? "peer",
    task: index === 0 ? { id: index + 1, title: "Review the release notes" } : undefined,
    working: index === 0,
  }));
  return <SlpcTeamStage members={members} open={open()} onOpenChange={setOpen} onTag={() => undefined} />;
}

/** Six members on the stage, with the stage open. */
export const StageOpen: Story = {
  render: () => <TeamStage initial />,
};

/** The same stage collapsed to its thin bar. */
export const StageClosed: Story = {
  render: () => <TeamStage initial={false} />,
};
