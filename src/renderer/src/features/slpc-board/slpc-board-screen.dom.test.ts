import type { SlpcItemPage, SlpcOverview } from "@brewbot/contracts/ipc";
import { render, screen, waitFor } from "@solidjs/testing-library";
import { describe, expect, it, vi } from "vitest";
import { SlpcBoardScreen } from "./SlpcBoardScreen";
import type { SlpcBoardHost } from "./slpc-board-port";

function fakeHost() {
  const overview = vi.fn(
    async (): Promise<SlpcOverview> => ({
      stateCounts: { New: 0, Accepted: 0, Active: 0, Resolved: 0, Closed: 0, Blocked: 0, Removed: 0 },
      pendingApproval: 0,
    }),
  );
  const items = vi.fn(async (): Promise<SlpcItemPage> => ({ items: [], total: 0, page: 1 }));
  const host: SlpcBoardHost = {
    overview,
    items,
    item: vi.fn(async () => null),
    apply: vi.fn(async () => ({ itemId: null, item: null })),
    settings: vi.fn(async () => ({ enabled: true })),
    setSettings: vi.fn(async (input) => input),
    roles: vi.fn(async () => []),
    setRole: vi.fn(async () => []),
    newGoal: vi.fn(async () => ({ itemId: null, item: null })),
    approve: vi.fn(async () => ({ items: [] })),
    dropItem: vi.fn(async () => ({ itemId: null, item: null })),
    askForChanges: vi.fn(async () => ({ itemId: null, item: null })),
    onChanged: vi.fn(() => () => {}),
  };
  return { host, overview, items };
}

describe("R-SB-13 page loads inside a component scope", () => {
  it("R-SB-13 the first load runs from the component body and the page leaves loading", async () => {
    const { host, overview, items } = fakeHost();
    render(() => SlpcBoardScreen({ host, agents: [] }));
    await waitFor(() => expect(overview).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(items).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByRole("status")).toBeNull());
  });
});
