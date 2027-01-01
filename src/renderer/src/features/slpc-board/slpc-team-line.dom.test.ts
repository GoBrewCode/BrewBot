import type { SlpcChannelRole, SlpcItemPage, SlpcOverview } from "@brewbot/contracts/ipc";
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
        chiefAgentId: null,
        departments: [],
        leaders: [],
      }),
    ),
    items: vi.fn(async (): Promise<SlpcItemPage> => ({ items: [], total: 0, page: 1 })),
    item: vi.fn(async () => null),
    apply: vi.fn(async () => ({ itemId: null, item: null })),
    settings: vi.fn(async () => ({ enabled: true })),
    setSettings: vi.fn(async (input) => input),
    roles: vi.fn(roles),
    concurrency: vi.fn(async () => ({ running: 0, limit: null, queue: [] })),
    setRole: vi.fn(async () => []),
    newGoal: vi.fn(async () => ({ itemId: null, item: null })),
    approve: vi.fn(async () => ({ items: [] })),
    dropItem: vi.fn(async () => ({ itemId: null, item: null })),
    deleteItem: vi.fn(async () => ({ itemId: null, item: null })),
    askForChanges: vi.fn(async () => ({ itemId: null, item: null })),
    factory: vi.fn(async () => {
      throw new Error("not used");
    }),
    factorySeries: vi.fn(async () => {
      throw new Error("not used");
    }),
    factoryRuns: vi.fn(async () => {
      throw new Error("not used");
    }),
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

function renderScreen(host: SlpcBoardHost, onCompleteTeam?: (channelId: string) => Promise<void>, channelId?: string) {
  return render(() =>
    SlpcBoardScreen({ host, agents: AGENTS, groups: GROUPS, onCompleteTeam, channelId: channelId ?? null }),
  );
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
    renderScreen(host, undefined, "channel-a");

    await waitFor(() => expect(teamText()).toContain("QC bot"));
    expect(teamText()).toContain("Supervisor");
    expect(teamText()).toContain("Supervisor bot");
    expect(teamText()).toContain("Lead bot");
    expect(teamText()).toContain("Peer");
    expect(teamText()).toContain("Peer bot");
  });

  it("R-UI-06 names the missing role, and one button adds the missing bots", async () => {
    const { host } = fakeHost(async () => NO_QC_TEAM);
    const onCompleteTeam = vi.fn(async () => undefined);
    renderScreen(host, onCompleteTeam, "channel-a");

    expect(await screen.findByText("This team still needs: QC")).toBeTruthy();
    fireEvent.click(
      within(await screen.findByRole("region", { name: "Channel team" })).getByRole("button", {
        name: "Add missing bots",
      }),
    );
    expect(onCompleteTeam).toHaveBeenCalledWith("channel-a");
  });

  it("R-UI-06 shows no team line and no missing-role text while the roles are still loading", async () => {
    const { host } = fakeHost(() => new Promise<SlpcChannelRole[]>(() => undefined));
    renderScreen(host, undefined, "channel-a");
    await waitFor(() => expect(host.roles).toHaveBeenCalledWith("channel-a"));
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(teamLine()).toBeNull();
    expect(screen.queryByText("This team still needs: QC")).toBeNull();
  });

  it("R-UI-06 shows no team line and no missing-role text when the roles read fails", async () => {
    const { host } = fakeHost(async () => {
      throw new Error("roles unavailable");
    });
    renderScreen(host, undefined, "channel-a");
    await waitFor(() => expect(host.roles).toHaveBeenCalledWith("channel-a"));
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(teamLine()).toBeNull();
    expect(screen.queryByText("This team still needs: QC")).toBeNull();
  });

  it("R-UI-06 is not shown in All work", async () => {
    const { host } = fakeHost(async () => FULL_TEAM);
    renderScreen(host);

    await waitFor(() => expect(host.items).toHaveBeenCalled());
    expect(teamLine()).toBeNull();
    expect(host.roles).not.toHaveBeenCalled();
  });

  it("R-UI-06 reloads the team when the board changes", async () => {
    let current: SlpcChannelRole[] = FULL_TEAM;
    const { host, emitChanged } = fakeHost(async () => current);
    renderScreen(host, undefined, "channel-a");
    await waitFor(() => expect(teamText()).toContain("QC bot"));

    current = NO_QC_TEAM;
    emitChanged();

    expect(await screen.findByText("This team still needs: QC")).toBeTruthy();
  });

  it("R-UI-06 drops an answer for a channel that is no longer chosen", async () => {
    const pending = new Map<string, (roles: SlpcChannelRole[]) => void>();
    const { host } = fakeHost(
      (channelId) => new Promise<SlpcChannelRole[]>((resolve) => pending.set(channelId, resolve)),
    );
    const first = renderScreen(host, undefined, "channel-a");
    await waitFor(() => expect(pending.has("channel-a")).toBe(true));
    first.unmount();
    renderScreen(host, undefined, "channel-b");
    await waitFor(() => expect(pending.has("channel-b")).toBe(true));

    pending.get("channel-b")?.(NO_QC_TEAM);
    expect(await screen.findByText("This team still needs: QC")).toBeTruthy();

    pending.get("channel-a")?.(FULL_TEAM);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(teamText()).not.toContain("QC bot");
    expect(screen.getByText("This team still needs: QC")).toBeTruthy();
  });
});

describe("a channel without a full team", () => {
  it("shows one line for a channel without a team", async () => {
    const { host } = fakeHost(async () => []);
    renderScreen(host, undefined, "channel-a");

    await waitFor(() => expect(teamText()).toContain("This team still needs: Supervisor, Lead, Peer, QC"));
  });

  it("does not offer another channel for a goal when the open channel has no Lead", async () => {
    const { host } = fakeHost(async (channelId) => (channelId === "channel-b" ? FULL_TEAM : []));
    renderScreen(host, undefined, "channel-a");
    fireEvent.click(await screen.findByRole("button", { name: "New goal" }));

    expect(await screen.findByText(/This team is not complete/)).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
