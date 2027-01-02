import type {
  ServerSummary,
  SlpcApplyResult,
  SlpcChange,
  SlpcItemDetail,
  SlpcItemPage,
  SlpcItemsInput,
  SlpcListItem,
  SlpcOverview,
  SlpcState,
  SlpcWorkItem,
} from "@brewbot/contracts/ipc";
import { EMPTY_SLPC_FILTER } from "@brewbot/ui/features/slpc-board/slpc-board-model";
import { PAGE_RAIL_PINNABLE_PAGES } from "@brewbot/ui/features/window/PageRail";
import { describe, expect, it, vi } from "vitest";
import { railPinnedPages } from "../window/rail-pins";
import { createSlpcBoardController, type SlpcBoardPort } from "./slpc-board-controller";
import { slpcBoardAvailable } from "./slpc-board-rail";

const COUNTS: Record<SlpcState, number> = {
  New: 2,
  Accepted: 0,
  Active: 1,
  Resolved: 0,
  Closed: 0,
  Blocked: 0,
  Removed: 0,
};

function withCounts(item: SlpcWorkItem): SlpcListItem {
  return { ...item, childTotal: 0, childDone: 0, allowedNextStates: [] };
}

function demoItem(id: number): SlpcWorkItem {
  return {
    id,
    type: "Task",
    title: `Task demo ${id}`,
    description: "",
    acceptanceCriteria: "",
    state: "New",
    priority: "P2",
    severity: null,
    parentId: null,
    assigneeAgentId: null,
    assigneeLabel: null,
    worktreePath: null,
    worktreeBranch: null,
    specPath: null,
    channelId: null,
    rootTaskId: null,
    approvedAt: null,
    approvedBy: null,
    goal: false,
    taskOutcome: null,
    qcTaskId: null,
    createdAt: "2026-12-01T09:00:00.000Z",
    updatedAt: "2026-12-01T09:00:00.000Z",
  };
}

function detailOf(item: SlpcWorkItem): SlpcItemDetail {
  return { item, activity: [], interventions: [], children: [], allowedNextStates: [] };
}

function fakePort(overrides: Partial<SlpcBoardPort> = {}) {
  const calls: { overview: number; items: SlpcItemsInput[]; apply: SlpcChange[] } = {
    overview: 0,
    items: [],
    apply: [],
  };
  let listener: (() => void) | undefined;
  const port: SlpcBoardPort = {
    overview: async (): Promise<SlpcOverview> => {
      calls.overview += 1;
      return {
        stateCounts: COUNTS,
        pendingApproval: 0,
        supervisorAgentId: null,
        chiefAgentId: null,
        departments: [],
        leaders: [],
      };
    },
    items: async (input): Promise<SlpcItemPage> => {
      calls.items.push(input);
      return { items: [withCounts(demoItem(1)), withCounts(demoItem(2))], total: 2, page: input.page ?? 1 };
    },
    item: async (itemId) => detailOf(demoItem(itemId)),
    apply: async (change): Promise<SlpcApplyResult> => {
      calls.apply.push(change);
      return { itemId: 7, item: demoItem(7) };
    },
    onChanged: (next) => {
      listener = () => next();
      return () => {
        listener = undefined;
      };
    },
    ...overrides,
  };
  return { port, calls, emitChanged: () => listener?.() };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("R-SB-13 slpc board page controller", () => {
  it("R-SW-11 counts only the picked channel", async () => {
    const { port } = fakePort({
      items: async (input): Promise<SlpcItemPage> => {
        const { channelId, state, approval } = input.filter ?? {};
        const total = channelId === "group-1" && (state === "Active" || approval === "pending") ? 3 : 0;
        return { items: [], total, page: 1 };
      },
    });
    const board = createSlpcBoardController(port);
    await flush();
    expect(board.stateCounts().New).toBe(2);
    board.setFilter({ ...board.filter(), channelId: "group-1" });
    await vi.waitFor(() => expect(board.stateCounts().Active).toBe(3));
    expect(board.stateCounts().New).toBe(0);
    expect(board.pendingApproval()).toBe(3);
    board.dispose();
  });

  it("shows the last page when the open page has no items any more", async () => {
    let total = 51;
    const { port, emitChanged } = fakePort({
      items: async (input): Promise<SlpcItemPage> => {
        const page = input.page ?? 1;
        const size = Math.max(0, Math.min(50, total - (page - 1) * 50));
        return { items: Array.from({ length: size }, (_, index) => withCounts(demoItem(index + 1))), total, page };
      },
    });
    const board = createSlpcBoardController(port);
    await flush();
    board.setPage(2);
    await vi.waitFor(() => expect(board.items()).toHaveLength(1));
    total = 50;
    emitChanged();

    await vi.waitFor(() => expect(board.items()).toHaveLength(50));
    expect(board.page()).toBe(1);
    board.dispose();
  });

  it("does not show the error of one item on the next item", async () => {
    const { port } = fakePort({ apply: () => Promise.reject(new Error("error.slpc.transition")) });
    const board = createSlpcBoardController(port);
    board.select(1);
    await board.apply({ kind: "transition", itemId: 1, state: "Closed" });
    await flush();
    expect(board.actionError()).toBeDefined();
    board.select(2);
    await flush();

    expect(board.actionError()).toBeUndefined();
    board.dispose();
  });

  it("R-SB-13 loads the counts and the first page, status goes loading then ready", async () => {
    const { port, calls } = fakePort();
    const board = createSlpcBoardController(port);
    expect(board.status()).toBe("loading");
    await flush();
    expect(board.status()).toBe("ready");
    expect(board.stateCounts().New).toBe(2);
    expect(board.items().map((item) => item.id)).toEqual([1, 2]);
    expect(board.total()).toBe(2);
    expect(calls.overview).toBe(1);
    expect(calls.items).toEqual([{ filter: {}, page: 1 }]);
    board.dispose();
  });

  it("R-SB-13 a failed load sets status error, and retry loads again", async () => {
    let fail = true;
    const { port, calls } = fakePort({
      overview: async () => {
        calls.overview += 1;
        if (fail) throw new Error("offline");
        return {
          stateCounts: COUNTS,
          pendingApproval: 0,
          supervisorAgentId: null,
          chiefAgentId: null,
          departments: [],
          leaders: [],
        };
      },
    });
    const board = createSlpcBoardController(port);
    await flush();
    expect(board.status()).toBe("error");
    expect(board.error()).toBeInstanceOf(Error);
    fail = false;
    await board.retry();
    await flush();
    expect(board.status()).toBe("ready");
    expect(board.error()).toBeUndefined();
    expect(calls.overview).toBe(2);
    board.dispose();
  });

  it("R-SB-13 a slpc-board-changed event reloads the board", async () => {
    const { port, calls, emitChanged } = fakePort();
    const board = createSlpcBoardController(port);
    await flush();
    emitChanged();
    await flush();
    expect(calls.overview).toBe(2);
    expect(calls.items).toHaveLength(2);
    board.dispose();
  });

  it("R-SB-13 setFilter sends the new filter and goes back to page 1", async () => {
    const { port, calls } = fakePort();
    const board = createSlpcBoardController(port);
    await flush();
    board.setPage(2);
    await flush();
    board.setFilter({ ...EMPTY_SLPC_FILTER, state: "Active", text: " demo " });
    await flush();
    expect(calls.items.at(-1)).toEqual({ filter: { state: "Active", text: "demo" }, page: 1 });
    board.dispose();
  });

  it("R-SB-13 an intake that creates an item opens the new item", async () => {
    const { port, calls } = fakePort({
      item: async (itemId) => detailOf(demoItem(itemId)),
    });
    const board = createSlpcBoardController(port);
    await flush();
    const change: SlpcChange = {
      kind: "intake",
      workType: "Task",
      summary: "Demo request",
      lane: "normal",
      createItem: true,
    };
    const result = await board.apply(change);
    await flush();
    expect(result?.itemId).toBe(7);
    expect(calls.apply).toEqual([change]);
    expect(board.selected()).toBe(7);
    expect(board.detail()?.item.id).toBe(7);
    expect(board.busy()).toBe(false);
    board.dispose();
  });

  it("R-SB-13 a failed change sets actionError and returns null", async () => {
    const { port } = fakePort({
      apply: async () => {
        throw new Error("rejected");
      },
    });
    const board = createSlpcBoardController(port);
    await flush();
    const result = await board.apply({ kind: "transition", itemId: 1, state: "Closed" });
    expect(result).toBeNull();
    expect(board.actionError()).toBeInstanceOf(Error);
    expect(board.busy()).toBe(false);
    board.dispose();
  });

  it("R-SB-13 apply intake selects the new item and loads its detail", async () => {
    const loaded: number[] = [];
    const { port } = fakePort({
      item: async (itemId) => {
        loaded.push(itemId);
        return detailOf(demoItem(itemId));
      },
    });
    const board = createSlpcBoardController(port);
    await flush();
    await board.apply({ kind: "intake", workType: "Task", summary: "Demo request", lane: "normal", createItem: true });
    await flush();
    expect(board.selected()).toBe(7);
    expect(loaded).toContain(7);
    expect(board.detail()?.item.id).toBe(7);
    board.dispose();
  });

  it("R-SB-13 apply transition reloads list and detail", async () => {
    const { port, calls } = fakePort();
    const board = createSlpcBoardController(port);
    board.select(1);
    await flush();
    const overviewBefore = calls.overview;
    const itemsBefore = calls.items.length;
    await board.apply({ kind: "transition", itemId: 1, state: "Closed" });
    await flush();
    expect(calls.apply).toEqual([{ kind: "transition", itemId: 1, state: "Closed" }]);
    expect(calls.overview).toBeGreaterThan(overviewBefore);
    expect(calls.items.length).toBeGreaterThan(itemsBefore);
    expect(board.selected()).toBe(1);
    expect(board.detail()?.item.id).toBe(1);
    board.dispose();
  });
});

describe("R-SB-13 slpc board rail button", () => {
  const server = (kind: "local" | "remote", role: "admin" | "member", capabilities: string[]): ServerSummary => ({
    id: "s1",
    name: "Server",
    kind,
    role,
    state: "online",
    apiUrl: null,
    remoteDesktopAvailable: false,
    logoUrl: null,
    active: true,
    notificationsMuted: false,
    notificationsMutedUntil: null,
    notificationLevel: "all",
    compatibility: {
      localAppVersion: "1.0.0",
      hostAppVersion: "1.0.0",
      localProtocol: { minimum: 9, maximum: 10 },
      hostProtocol: { minimum: 9, maximum: 10 },
      negotiatedProtocol: 10,
      capabilities,
    },
  });
  it("R-SB-13 shows for an admin with the switch on, and on a joined server that shares it", () => {
    const local = server("local", "admin", []);
    expect(slpcBoardAvailable(local, true)).toBe(true);
    expect(slpcBoardAvailable(local, false)).toBe(false);
    expect(slpcBoardAvailable(local, undefined)).toBe(false);
    expect(slpcBoardAvailable(server("remote", "admin", ["slpc-board-v1"]), true)).toBe(true);
    expect(slpcBoardAvailable(server("remote", "admin", []), true)).toBe(false);
    expect(slpcBoardAvailable(server("remote", "member", ["slpc-board-v1"]), true)).toBe(false);
  });
});

describe("R-SB-13 slpc board rail default", () => {
  it("R-SB-13 Agent factory is pinned on the rail by default", () => {
    expect(railPinnedPages(PAGE_RAIL_PINNABLE_PAGES, {})).toContain("openFactory");
  });
});
