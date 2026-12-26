import { describe, expect, it, vi } from "vitest";
import { createSlpcBoardController, type SlpcBoardPort } from "./slpc-board-controller";

describe("R-SW-16 opening an item", () => {
  it("R-SW-16 each click loads the clicked item, also the first one", async () => {
    const item = vi.fn(async () => null);
    const port: SlpcBoardPort = {
      overview: async () => ({
        stateCounts: { New: 0, Accepted: 0, Active: 0, Resolved: 0, Closed: 0, Blocked: 0, Removed: 0 },
        pendingApproval: 0,
        supervisorAgentId: null,
        chiefAgentId: null,
        departments: [],
        leaders: [],
      }),
      items: async () => ({ items: [], total: 0, page: 1 }),
      item,
      apply: () => Promise.reject(new Error("not used")),
      onChanged: () => () => undefined,
    };
    const board = createSlpcBoardController(port);
    board.select(4);
    await vi.waitFor(() => expect(item.mock.calls).toEqual([[4]]));
    board.select(7);
    await vi.waitFor(() => expect(item.mock.calls).toEqual([[4], [7]]));
    board.dispose();
  });
});
