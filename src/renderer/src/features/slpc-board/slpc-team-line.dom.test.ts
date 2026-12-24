import type { SlpcBoardSettings, SlpcChannelRole, SlpcItemPage, SlpcOverview } from "@brewbot/contracts/ipc";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@solidjs/testing-library";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SlpcBoardScreen } from "./SlpcBoardScreen";
import type { SlpcBoardHost } from "./slpc-board-port";

const GROUPS = [
  { id: "channel-a", name: "Channel A" },
  { id: "channel-b", name: "Channel B" },
];

const AGENTS = [
  { id: "sup", name: "Supervisor bot", avatarSeed: "s", avatarHue: null, avatarColor: null, avatarUrl: null },
  { id: "lead", name: "Lead bot", avatarSeed: "l", avatarHue: null, avatarColor: null, avatarUrl: null },
  { id: "peer", name: "Peer bot", avatarSeed: "p", avatarHue: null, avatarColor: null, avatarUrl: null },
  { id: "qc", name: "QC bot", avatarSeed: "q", avatarHue: null, avatarColor: null, avatarUrl: null },
];

const FULL_TEAM: SlpcChannelRole[] = [
  { agentId: "sup", role: "supervisor" },
  { agentId: "lead", role: "lead" },
  { agentId: "peer", role: "peer" },
  { agentId: "qc", role: "qc" },
];

const NO_QC_TEAM: SlpcChannelRole[] = [
  { agentId: "sup", role: "supervisor" },
  { agentId: "lead", role: "lead" },
  { agentId: "peer", role: "peer" },
];

function fakeHost(roles: (channelId: string) => Promise<SlpcChannelRole[]>) {
  const listeners = new Set<() => void>();
  const host: SlpcBoardHost = {
    overview: vi.fn(
      async (): Promise<SlpcOverview> => ({
        stateCounts: { New: 1, Accepted: 0, Active: 0, Resolved: 0, Closed: 0, Blocked: 0, Removed: 0 },
        pendingApproval: 0,
        supervisorAgentId: null,
      }),
    ),
    items: vi.fn(async (): Promise<SlpcItemPage> => ({ items: [], total: 0, page: 1 })),
    item: vi.fn(async () => null),
    apply: vi.fn(async () => ({ itemId: null, item: null })),
    settings: vi.fn(async () => ({ enabled: true })),
    setSettings: vi.fn(async (input) => input),
    roles: vi.fn(roles),
    setRole: vi.fn(async () => []),
    newGoal: vi.fn(async () => ({ itemId: null, item: null })),
    approve: vi.fn(async () => ({ items: [] })),
    dropItem: vi.fn(async () => ({ itemId: null, item: null })),
    deleteItem: vi.fn(async () => ({ itemId: null, item: null })),
    askForChanges: vi.fn(async () => ({ itemId: null, item: null })),
    onChanged: vi.fn((listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    }),
  };
  return {
    host,
    emitChanged: () => {
      for (const listener of listeners) listener();
    },
  };
}

function renderScreen(host: SlpcBoardHost, onOpenGroup?: (channelId: string) => void) {
  return render(() => SlpcBoardScreen({ host, agents: AGENTS, groups: GROUPS, onOpenGroup }));
}

function teamLine(): HTMLElement | null {
  return screen.queryByRole("region", { name: "Channel team" });
}

function teamText(): string {
  return teamLine()?.textContent ?? "";
}

afterEach(() => {
  cleanup();
  window.localStorage.removeItem("openbot:slpc-board-view");
  vi.restoreAllMocks();
});

describe("R-UI-06 channel team line on the Harness page", () => {
  it("R-UI-06 shows the supervisor, lead, peers and QC with the bot names once a channel is chosen", async () => {
    const { host } = fakeHost(async () => FULL_TEAM);
    renderScreen(host);

    fireEvent.click(await screen.findByRole("button", { name: "Channel A" }));

    await waitFor(() => expect(teamText()).toContain("QC bot"));
    expect(teamText()).toContain("Supervisor");
    expect(teamText()).toContain("Supervisor bot");
    expect(teamText()).toContain("Lead bot");
    expect(teamText()).toContain("Peers");
    expect(teamText()).toContain("Peer bot");
  });

  it("R-UI-06 shows the plain missing-QC text and one button that opens the channel", async () => {
    const { host } = fakeHost(async () => NO_QC_TEAM);
    const onOpenGroup = vi.fn();
    renderScreen(host, onOpenGroup);

    fireEvent.click(await screen.findByRole("button", { name: "Channel A" }));

    expect(await screen.findByText("No QC: finished work waits for you")).toBeTruthy();
    fireEvent.click(
      within(await screen.findByRole("region", { name: "Channel team" })).getByRole("button", { name: "Open channel" }),
    );
    expect(onOpenGroup).toHaveBeenCalledWith("channel-a");
  });

  it("R-UI-06 shows no team line and no missing-role text while the roles are still loading", async () => {
    const { host } = fakeHost(() => new Promise<SlpcChannelRole[]>(() => undefined));
    renderScreen(host);

    fireEvent.click(await screen.findByRole("button", { name: "Channel A" }));
    await waitFor(() => expect(host.roles).toHaveBeenCalledWith("channel-a"));
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(teamLine()).toBeNull();
    expect(screen.queryByText("No QC: finished work waits for you")).toBeNull();
  });

  it("R-UI-06 shows no team line and no missing-role text when the roles read fails", async () => {
    const { host } = fakeHost(async () => {
      throw new Error("roles unavailable");
    });
    renderScreen(host);

    fireEvent.click(await screen.findByRole("button", { name: "Channel A" }));
    await waitFor(() => expect(host.roles).toHaveBeenCalledWith("channel-a"));
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(teamLine()).toBeNull();
    expect(screen.queryByText("No QC: finished work waits for you")).toBeNull();
  });

  it("R-UI-06 is not shown in All channels", async () => {
    const { host } = fakeHost(async () => FULL_TEAM);
    renderScreen(host);

    await screen.findByRole("button", { name: "All channels" });
    expect(teamLine()).toBeNull();
    expect(host.roles).not.toHaveBeenCalled();
  });

  it("R-UI-06 reloads the team when the board changes", async () => {
    let current: SlpcChannelRole[] = FULL_TEAM;
    const { host, emitChanged } = fakeHost(async () => current);
    renderScreen(host);
    fireEvent.click(await screen.findByRole("button", { name: "Channel A" }));
    await waitFor(() => expect(teamText()).toContain("QC bot"));

    current = NO_QC_TEAM;
    emitChanged();

    expect(await screen.findByText("No QC: finished work waits for you")).toBeTruthy();
  });

  it("R-UI-06 drops an answer for a channel that is no longer chosen", async () => {
    const pending = new Map<string, (roles: SlpcChannelRole[]) => void>();
    const { host } = fakeHost(
      (channelId) => new Promise<SlpcChannelRole[]>((resolve) => pending.set(channelId, resolve)),
    );
    renderScreen(host);

    fireEvent.click(await screen.findByRole("button", { name: "Channel A" }));
    await waitFor(() => expect(pending.has("channel-a")).toBe(true));
    fireEvent.click(screen.getByRole("button", { name: "Channel B" }));
    await waitFor(() => expect(pending.has("channel-b")).toBe(true));

    pending.get("channel-b")?.(NO_QC_TEAM);
    expect(await screen.findByText("No QC: finished work waits for you")).toBeTruthy();

    pending.get("channel-a")?.(FULL_TEAM);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(teamText()).not.toContain("QC bot");
    expect(screen.getByText("No QC: finished work waits for you")).toBeTruthy();
  });
});

describe("auto accept on the Harness page", () => {
  it("turns on for the open channel and keeps the other channels", async () => {
    const { host } = fakeHost(async () => FULL_TEAM);
    let saved: SlpcBoardSettings = { enabled: true, autoAcceptChannels: ["channel-b"] };
    host.settings = vi.fn(async () => saved);
    host.setSettings = vi.fn(async (input) => {
      saved = input;
      return saved;
    });
    renderScreen(host);
    fireEvent.click(await screen.findByRole("button", { name: "Channel A" }));

    const toggle = await screen.findByRole("switch", { name: "Auto accept" });
    fireEvent.click(toggle);

    await waitFor(() => expect(saved).toEqual({ enabled: true, autoAcceptChannels: ["channel-b", "channel-a"] }));
    await waitFor(() => expect(screen.getByRole("switch", { name: "Auto accept" })).toHaveProperty("checked", true));
  });

  it("shows one line and no switch for a channel without a team", async () => {
    const { host } = fakeHost(async () => []);
    renderScreen(host);
    fireEvent.click(await screen.findByRole("button", { name: "Channel A" }));

    await waitFor(() => expect(teamText()).toContain("This channel has no SLPC team yet."));
    expect(teamText()).not.toContain("No Lead");
    expect(screen.queryByRole("switch", { name: "Auto accept" })).toBeNull();
  });

  it("does not offer another channel for a goal when the open channel has no Lead", async () => {
    const { host } = fakeHost(async (channelId) => (channelId === "channel-b" ? FULL_TEAM : []));
    renderScreen(host);
    fireEvent.click(await screen.findByRole("button", { name: "Channel A" }));
    fireEvent.click(await screen.findByRole("button", { name: "New goal" }));

    expect(await screen.findByText(/This channel has no Lead yet/)).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
