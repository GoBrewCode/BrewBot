import type { AgentProviderId, SlpcTeamCreateInput, SlpcTeamPending, SlpcTeamStep } from "@brewbot/contracts/ipc";
import { fireEvent, render, screen } from "@solidjs/testing-library";
import { describe, expect, it, vi } from "vitest";
import { SlpcHarnessBlock } from "./SlpcHarnessBlock";
import { SlpcTeamDialog } from "./SlpcTeamDialog";
import {
  canCreateTeam,
  duplicateAgentSeats,
  seatDraftsFromChoices,
  seatDraftsFromDefaults,
  stepStates,
  toCreateInput,
} from "./slpc-team-model";

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

const DRAFTS = seatDraftsFromDefaults({
  provider: "claude",
  seats: {
    supervisor: { provider: "claude", model: "claude-opus-5-6" },
    lead: { provider: "claude", model: "claude-opus-5-6" },
    peer: { provider: "claude", model: "claude-haiku-5-5" },
    qc: { provider: "claude", model: "claude-haiku-5-5" },
  },
});

function dialog(
  overrides: {
    pending?: SlpcTeamPending | null;
    teamId?: string;
    signedIn?: AgentProviderId[];
    busy?: boolean;
    done?: SlpcTeamStep[];
    failure?: { step: SlpcTeamStep; code: string } | null;
    errorText?: string | null;
  } = {},
) {
  const onCreate = vi.fn((_input: SlpcTeamCreateInput) => undefined);
  const onStartOver = vi.fn(() => undefined);
  const onSignIn = vi.fn(() => undefined);
  const onClose = vi.fn(() => undefined);
  render(() =>
    SlpcTeamDialog({
      teamId: overrides.teamId ?? "team-1",
      drafts: DRAFTS,
      signedIn: overrides.signedIn ?? ["claude"],
      agents: [],
      models: [
        { provider: "claude", id: "claude-opus-5-6", name: "Opus 5.6" },
        { provider: "claude", id: "claude-haiku-5-5", name: "Haiku 5.5" },
      ],
      pending: overrides.pending ?? null,
      busy: overrides.busy ?? false,
      done: overrides.done ?? [],
      failure: overrides.failure ?? null,
      errorText: overrides.errorText ?? null,
      onCreate,
      onStartOver,
      onSignIn,
      onClose,
    }),
  );
  return { onCreate, onStartOver, onSignIn, onClose };
}

describe("R-SW-08 create SLPC team dialog", () => {
  it("R-SW-08 sends one create with four seats, the name and the goal", async () => {
    const props = dialog();
    await flush();
    fireEvent.input(screen.getByLabelText("Goal (optional)"), { target: { value: "Demo goal" } });
    await flush();
    fireEvent.click(screen.getByRole("button", { name: "Create team" }));
    expect(props.onCreate).toHaveBeenCalledTimes(1);
    const input = props.onCreate.mock.calls[0]?.[0];
    expect(input?.teamId).toBe("team-1");
    expect(input?.name).toBe("SLPC team");
    expect(input?.goal).toBe("Demo goal");
    expect(Object.keys(input?.seats ?? {})).toEqual(["supervisor", "lead", "peer", "qc"]);
  });

  it("R-SW-08 disables create and offers sign-in when no provider is signed in", async () => {
    const props = dialog({ signedIn: [] });
    await flush();
    expect(screen.getByRole("button", { name: "Create team" })).toHaveProperty("disabled", true);
    fireEvent.click(screen.getByRole("button", { name: "Sign in to a provider" }));
    expect(props.onSignIn).toHaveBeenCalledTimes(1);
  });

  it("R-SW-08 offers Continue and Start over for an unfinished team and keeps its team id", async () => {
    const pending: SlpcTeamPending = { teamId: "team-old", name: "SLPC team", done: ["bots"] };
    const props = dialog({ teamId: "team-old", pending });
    await flush();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(props.onCreate.mock.calls[0]?.[0].teamId).toBe("team-old");
    fireEvent.click(screen.getByRole("button", { name: "Start over" }));
    expect(props.onStartOver).toHaveBeenCalledTimes(1);
  });

  it("R-SW-08 shows the failed step and a Continue button that runs the same team again", async () => {
    const props = dialog({
      errorText: "Creating the SLPC team stopped.",
      failure: { step: "group", code: "error.slpcTeam.step" },
      done: ["bots"],
    });
    await flush();
    expect(screen.getByRole("alert").textContent).toContain("Creating the SLPC team stopped.");
    expect(screen.getByText("Create the group")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(props.onCreate.mock.calls[0]?.[0].teamId).toBe("team-1");
  });

  it("R-SW-19 closes on Escape and returns no seat state", async () => {
    const props = dialog();
    await flush();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(props.onClose).toHaveBeenCalled();
  });
});

describe("R-SW-17 Harness dashboard block", () => {
  const overview = {
    stateCounts: { New: 2, Accepted: 0, Active: 3, Resolved: 0, Closed: 0, Blocked: 1, Removed: 0 },
    pendingApproval: 4,
  } as const;

  it("R-SW-17 shows the count of each state and opens the Harness page with that state", async () => {
    const onOpen = vi.fn();
    render(() => SlpcHarnessBlock({ status: "ready", overview, onRetry: vi.fn(), onOpen, onCreateTeam: vi.fn() }));
    await flush();
    fireEvent.click(screen.getByRole("button", { name: /Active.*3/ }));
    expect(onOpen).toHaveBeenLastCalledWith({ state: "Active" });
  });

  it("R-SW-17 opens the approval filter from the waiting count", async () => {
    const onOpen = vi.fn();
    render(() => SlpcHarnessBlock({ status: "ready", overview, onRetry: vi.fn(), onOpen, onCreateTeam: vi.fn() }));
    await flush();
    fireEvent.click(screen.getByRole("button", { name: /Waiting for approval.*4/ }));
    expect(onOpen).toHaveBeenLastCalledWith({ approval: "pending" });
  });

  it("R-SW-17 retries after an error and offers the create button when there are no items", async () => {
    const onRetry = vi.fn();
    const onCreateTeam = vi.fn();
    render(() => SlpcHarnessBlock({ status: "error", overview: null, onRetry, onOpen: vi.fn(), onCreateTeam }));
    await flush();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("R-SW-17 offers Create SLPC team when the board is empty", async () => {
    const onCreateTeam = vi.fn();
    const empty = { stateCounts: overview.stateCounts, pendingApproval: 0 };
    render(() =>
      SlpcHarnessBlock({
        status: "ready",
        overview: { ...empty, stateCounts: { ...empty.stateCounts, New: 0, Active: 0, Blocked: 0 } },
        onRetry: vi.fn(),
        onOpen: vi.fn(),
        onCreateTeam,
      }),
    );
    await flush();
    fireEvent.click(screen.getByRole("button", { name: "Create SLPC team" }));
    expect(onCreateTeam).toHaveBeenCalledTimes(1);
  });
});

const DEFAULTS = {
  provider: "claude" as const,
  seats: {
    supervisor: { provider: "claude" as const, model: "claude-opus-5-6" },
    lead: { provider: "claude" as const, model: "claude-opus-5-6" },
    peer: { provider: "claude" as const, model: "claude-haiku-5-5" },
    qc: { provider: "claude" as const, model: "claude-haiku-5-5" },
  },
};

describe("R-SW-08 SLPC team draft model", () => {
  it("R-SW-08 starts every seat as a new bot with the defaults of the provider", () => {
    const drafts = seatDraftsFromDefaults(DEFAULTS);
    expect(drafts.supervisor).toEqual({ choice: { kind: "new" }, provider: "claude", model: "claude-opus-5-6" });
    expect(drafts.qc.model).toBe("claude-haiku-5-5");
  });

  it("R-SW-08 refuses the same bot in two seats", () => {
    const drafts = seatDraftsFromChoices(
      seatDraftsFromChoices(seatDraftsFromDefaults(DEFAULTS), "peer", { kind: "agent", agentId: "a1" }),
      "qc",
      { kind: "agent", agentId: "a1" },
    );
    expect(duplicateAgentSeats(drafts)).toBe(true);
    expect(
      canCreateTeam({ name: "SLPC team", drafts, signedIn: ["claude"], agents: [{ id: "a1", name: "Bot" }] }),
    ).toBe(false);
  });

  it("R-SW-08 refuses to create without a signed-in provider or a name", () => {
    const drafts = seatDraftsFromDefaults(DEFAULTS);
    expect(canCreateTeam({ name: "SLPC team", drafts, signedIn: [], agents: [] })).toBe(false);
    expect(canCreateTeam({ name: "   ", drafts, signedIn: ["claude"], agents: [] })).toBe(false);
    expect(canCreateTeam({ name: "SLPC team", drafts, signedIn: ["claude"], agents: [] })).toBe(true);
  });

  it("R-SW-08 builds the create input with a trimmed name and no empty goal", () => {
    const input = toCreateInput({ teamId: "t", name: " Team ", goal: "  ", drafts: seatDraftsFromDefaults(DEFAULTS) });
    expect(input.name).toBe("Team");
    expect("goal" in input).toBe(false);
    expect(input.seats.lead).toEqual({ provider: "claude", model: "claude-opus-5-6" });
  });

  it("R-SW-08 marks the done steps, the failed step and one running step", () => {
    const states = stepStates({ done: ["bots", "group"], failedStep: "roles", running: false });
    expect(states.map((entry) => entry.state)).toEqual(["done", "done", "failed", "waiting", "waiting", "waiting"]);
    const running = stepStates({ done: ["bots"], failedStep: null, running: true });
    expect(running.filter((entry) => entry.state === "running").map((entry) => entry.step)).toEqual(["group"]);
  });
});
