import type { SlpcChannelRole, SlpcListItem } from "@brewbot/contracts/ipc";
import { cleanup, fireEvent, render, screen } from "@solidjs/testing-library";
import { createComponent } from "@solidjs/web";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SlpcFactory, type SlpcFactoryProps } from "./SlpcFactory";
import type { SlpcBoardAgent } from "./slpc-board-model";

afterEach(() => cleanup());

function item(patch: Partial<SlpcListItem> & Pick<SlpcListItem, "id" | "state">): SlpcListItem {
  return {
    type: "Task",
    title: `Task ${patch.id}`,
    description: "",
    acceptanceCriteria: "",
    priority: "P2",
    severity: null,
    parentId: null,
    assigneeAgentId: "agent-2",
    assigneeLabel: null,
    worktreePath: null,
    worktreeBranch: null,
    specPath: null,
    channelId: "group-a",
    rootTaskId: null,
    approvedAt: "2026-12-02T00:00:00.000Z",
    approvedBy: "you",
    goal: false,
    taskOutcome: null,
    qcTaskId: null,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-02T00:00:00.000Z",
    childTotal: 0,
    childDone: 0,
    allowedNextStates: [],
    ...patch,
  };
}

const AGENTS: readonly SlpcBoardAgent[] = [
  { id: "agent-1", name: "Lead bot", avatarSeed: "seed-1", avatarHue: null, avatarColor: null, avatarUrl: null },
  { id: "agent-2", name: "Peer bot", avatarSeed: "seed-2", avatarHue: null, avatarColor: null, avatarUrl: null },
];

const ROLES: readonly SlpcChannelRole[] = [
  { agentId: "agent-1", role: "lead" },
  { agentId: "agent-2", role: "peer" },
];

function props(patch: Partial<SlpcFactoryProps> = {}): SlpcFactoryProps {
  return {
    title: "Factory A",
    goal: "Ship the factory",
    rules: ["Only you approve items", "One worktree per item"],
    items: [item({ id: 1, state: "New", approvedAt: null }), item({ id: 2, state: "Active" })],
    agents: AGENTS,
    roles: ROLES,
    onSelectItem: vi.fn(),
    onApproveAll: vi.fn(),
    onOpenBot: vi.fn(),
    ...patch,
  };
}

describe("R-FAC-02 card shows bot, progress and waiting flag", () => {
  it("renders a card with id, owner bot and child progress bar", () => {
    render(() =>
      createComponent(SlpcFactory, {
        ...props({
          items: [item({ id: 7, state: "Active", childTotal: 4, childDone: 1, assigneeAgentId: "agent-2" })],
        }),
      }),
    );
    const card = screen.getByText("#7").closest("button");
    expect(card).not.toBeNull();
    expect(card?.textContent).toContain("Peer bot");
    expect(card?.textContent).toContain("1 of 4 done");
  });

  it("marks a blocked item as waiting for the person", () => {
    render(() => createComponent(SlpcFactory, { ...props({ items: [item({ id: 8, state: "Blocked" })] }) }));
    expect(screen.getByText("Waiting for you")).not.toBeNull();
  });
});

describe("R-FAC-03 approve-all only from the person, through the app flow", () => {
  it("offers one approve-all button with the pending count and does not auto-approve", () => {
    const onApproveAll = vi.fn();
    render(() => createComponent(SlpcFactory, { ...props({ onApproveAll }) }));
    const button = screen.getByText("Approve all (1)");
    fireEvent.click(button);
    expect(onApproveAll).toHaveBeenCalledTimes(1);
  });

  it("hides approve-all when nothing waits for approval", () => {
    render(() => createComponent(SlpcFactory, { ...props({ items: [item({ id: 9, state: "Closed" })] }) }));
    expect(screen.queryByText(/Approve all/)).toBeNull();
    expect(screen.getByText("Nothing waits for your approval.")).not.toBeNull();
  });
});

describe("R-FAC-04 left rail", () => {
  it("shows goal, rules and the bots with their current work", () => {
    render(() => createComponent(SlpcFactory, { ...props() }));
    expect(screen.getByText("Ship the factory")).not.toBeNull();
    expect(screen.getByText("Only you approve items")).not.toBeNull();
    expect(screen.getByText("Lead bot")).not.toBeNull();
    expect(screen.getByText("1 item in progress")).not.toBeNull();
  });
});

describe("R-FAC-05 preview strip", () => {
  it("shows the working bot's current item and opens the bot screen on click", () => {
    const onOpenBot = vi.fn();
    render(() => createComponent(SlpcFactory, { ...props({ onOpenBot }) }));
    const preview = screen.getByText("Running").closest("button");
    expect(preview).not.toBeNull();
    if (preview) fireEvent.click(preview);
    expect(onOpenBot).toHaveBeenCalledWith("agent-2");
  });
});
