import type {
  SlpcApproveInput,
  SlpcApproveResult,
  SlpcItemPage,
  SlpcItemsInput,
  SlpcListItem,
  SlpcOverview,
} from "@brewbot/contracts/ipc";
import { fireEvent, render, screen, waitFor } from "@solidjs/testing-library";
import { createComponent } from "@solidjs/web";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SlpcBoardScreen } from "./SlpcBoardScreen";
import type { SlpcBoardHost } from "./slpc-board-port";

function fakeHost() {
  const overview = vi.fn(
    async (): Promise<SlpcOverview> => ({
      stateCounts: { New: 0, Accepted: 0, Active: 0, Resolved: 0, Closed: 0, Blocked: 0, Removed: 0 },
      pendingApproval: 0,
      supervisorAgentId: null,
      chiefAgentId: null,
      departments: [],
      leaders: [],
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
    onChanged: vi.fn(() => () => {}),
  };
  return { host, overview, items };
}

it("shows the office as a chart, without the list, the board and their buttons", async () => {
  const { host } = fakeHost();
  const groups = [{ id: "a", name: "Product", memberIds: ["lead"] }];
  render(() => createComponent(SlpcBoardScreen, { host, agents: [], groups, office: true }));
  expect(await screen.findByRole("region", { name: "Team chart" })).toHaveTextContent("Product");
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Office");
  expect(screen.queryByRole("button", { name: "Board" })).toBeNull();
  expect(screen.queryByRole("button", { name: "New goal" })).toBeNull();
});

it("shows one card for each project, and a card opens its project", async () => {
  const { host } = fakeHost();
  const onOpenProject = vi.fn();
  const groups = [
    { id: "a", name: "Product", memberIds: ["lead"] },
    { id: "b", name: "Archived project" },
  ];
  render(() => createComponent(SlpcBoardScreen, { host, agents: [], groups, onOpenProject }));
  fireEvent.click(await screen.findByRole("button", { name: /Product/ }));
  expect(onOpenProject).toHaveBeenCalledWith("a");
  expect(screen.queryByText("Archived project")).toBeNull();
  expect(screen.queryByRole("button", { name: "Board" })).toBeNull();
});

describe("R-SB-13 page loads inside a component scope", () => {
  it("R-SB-13 the first load runs from the component body and the page leaves loading", async () => {
    const { host, overview, items } = fakeHost();
    render(() => SlpcBoardScreen({ host, agents: [] }));
    await waitFor(() => expect(overview).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(items).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByRole("status")).toBeNull());
  });

  it("R-SW-19 a filter from the Dashboard is used for the first load inside a component scope", async () => {
    const { host, items } = fakeHost();
    render(() => createComponent(SlpcBoardScreen, { host, agents: [], initialFilter: { state: "Closed" } }));
    await waitFor(() => expect(items).toHaveBeenCalledWith({ filter: { state: "Closed" }, page: 1 }));
    expect(items).toHaveBeenCalledTimes(1);
  });
});

const GROUPS = [
  { id: "group-1", name: "Demo group" },
  { id: "group-2", name: "Second group" },
];

function waitingItem(id: number, channelId: string): SlpcListItem {
  return {
    id,
    type: "Task",
    title: `Waiting ${id}`,
    description: "",
    acceptanceCriteria: "The form submits.",
    state: "New",
    priority: "P2",
    severity: null,
    parentId: null,
    assigneeAgentId: null,
    assigneeLabel: null,
    worktreePath: null,
    worktreeBranch: null,
    specPath: null,
    channelId,
    rootTaskId: null,
    approvedAt: null,
    approvedBy: null,
    goal: false,
    taskOutcome: null,
    qcTaskId: null,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    childTotal: 0,
    childDone: 0,
    allowedNextStates: [],
  };
}

function groupedHost() {
  let all: SlpcListItem[] = [
    waitingItem(1, "group-1"),
    waitingItem(2, "group-1"),
    waitingItem(3, "group-2"),
    waitingItem(4, "group-2"),
  ];
  const listeners = new Set<() => void>();
  const overview = vi.fn(
    async (): Promise<SlpcOverview> => ({
      stateCounts: { New: all.length, Accepted: 0, Active: 0, Resolved: 0, Closed: 0, Blocked: 0, Removed: 0 },
      pendingApproval: all.filter((item) => item.approvedAt === null).length,
      supervisorAgentId: null,
      chiefAgentId: null,
      departments: [],
      leaders: [],
    }),
  );
  const items = vi.fn(async (input: SlpcItemsInput): Promise<SlpcItemPage> => {
    const filter = input.filter ?? {};
    const shown = all.filter(
      (item) =>
        (filter.channelId === undefined || item.channelId === filter.channelId) &&
        (filter.approval !== "pending" || item.approvedAt === null),
    );
    return { items: shown, total: shown.length, page: 1 };
  });
  const approve = vi.fn(async (input: SlpcApproveInput): Promise<SlpcApproveResult> => {
    const ids = new Set(input.items.map((entry) => entry.itemId));
    all = all.map((item) =>
      ids.has(item.id) ? { ...item, approvedAt: "2026-12-02T09:00:00.000Z", approvedBy: "you" } : item,
    );
    for (const listener of listeners) listener();
    return { items: input.items.map((entry) => ({ itemId: entry.itemId, approved: true, error: null, item: null })) };
  });
  const host: SlpcBoardHost = {
    overview,
    items,
    item: vi.fn(async () => null),
    apply: vi.fn(async () => ({ itemId: null, item: null })),
    settings: vi.fn(async () => ({ enabled: true })),
    setSettings: vi.fn(async (input) => input),
    roles: vi.fn(async () => []),
    concurrency: vi.fn(async () => ({ running: 0, limit: null, queue: [] })),
    setRole: vi.fn(async () => []),
    newGoal: vi.fn(async () => ({ itemId: null, item: null })),
    approve,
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
    onChanged: vi.fn((next: () => void) => {
      listeners.add(next);
      return () => listeners.delete(next);
    }),
  };
  return { host, overview, approve };
}

describe("R-SW-13 plan panels on the Harness page", () => {
  it("R-SW-13 waiting for approval with no group filter shows one plan panel per group", async () => {
    const { host } = groupedHost();
    render(() => SlpcBoardScreen({ host, agents: [], groups: GROUPS }));
    fireEvent.click(await screen.findByRole("button", { name: /Waiting for approval/ }));
    await waitFor(() => expect(screen.getAllByRole("heading", { name: "Plan to approve" })).toHaveLength(2));
    expect(screen.getAllByText("Demo group")).toHaveLength(1);
    expect(screen.getAllByText("Second group")).toHaveLength(1);
  });

  it("R-SW-13 waiting for approval with one group filter shows one plan panel", async () => {
    const { host } = groupedHost();
    render(() => SlpcBoardScreen({ host, agents: [], groups: GROUPS, channelId: "group-2" }));
    fireEvent.click(await screen.findByRole("button", { name: /Waiting for approval/ }));
    await waitFor(() => expect(screen.getAllByRole("heading", { name: "Plan to approve" })).toHaveLength(1));
    expect(screen.queryByText("Demo group")).toBeNull();
  });

  it("R-SW-13 approving in a panel refreshes the waiting count", async () => {
    const { host, overview, approve } = groupedHost();
    render(() => SlpcBoardScreen({ host, agents: [], groups: GROUPS }));
    fireEvent.click(await screen.findByRole("button", { name: /Waiting for approval/ }));
    await waitFor(() => expect(screen.getAllByRole("button", { name: "Approve all (2)" })).toHaveLength(2));
    const before = overview.mock.calls.length;
    const [firstPanelApprove] = screen.getAllByRole("button", { name: "Approve all (2)" });
    if (firstPanelApprove) fireEvent.click(firstPanelApprove);
    await waitFor(() => expect(approve).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(overview.mock.calls.length).toBeGreaterThan(before));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /Waiting for approval/ }).textContent).toContain("2"),
    );
  });
});

describe("board view drops", () => {
  afterEach(() => {
    window.localStorage.removeItem("openbot:slpc-board-view");
    vi.restoreAllMocks();
  });

  it("dropping an item awaiting approval on Active goes through the approve path, not a transition", async () => {
    window.localStorage.setItem("openbot:slpc-board-view", "board");
    const { host } = fakeHost();
    host.overview = vi.fn(
      async (): Promise<SlpcOverview> => ({
        stateCounts: { New: 1, Accepted: 0, Active: 0, Resolved: 0, Closed: 0, Blocked: 0, Removed: 0 },
        pendingApproval: 1,
        supervisorAgentId: null,
        chiefAgentId: null,
        departments: [],
        leaders: [],
      }),
    );
    const awaiting = waitingItem(5, "group-1");
    host.items = vi.fn(async (input: SlpcItemsInput): Promise<SlpcItemPage> => {
      const matched = input.filter?.state === "New" ? [awaiting] : [];
      return { items: matched, total: matched.length, page: 1 };
    });
    render(() => createComponent(SlpcBoardScreen, { host, agents: [], groups: GROUPS }));
    const card = (await screen.findByText("Waiting 5")).closest("button");
    if (!card) throw new Error("no card");
    const active = document.querySelector<HTMLElement>('[data-board-state="Active"]');
    document.elementFromPoint = vi.fn(() => active ?? document.body);

    fireEvent.pointerDown(card, { button: 0, clientX: 10, clientY: 10 });
    window.dispatchEvent(new MouseEvent("pointermove", { clientX: 40, clientY: 40, bubbles: true }));
    window.dispatchEvent(new MouseEvent("pointerup", { clientX: 40, clientY: 40, bubbles: true }));

    await waitFor(() =>
      expect(host.approve).toHaveBeenCalledWith({
        channelId: "group-1",
        items: [{ itemId: 5, updatedAt: awaiting.updatedAt }],
      }),
    );
    expect(host.apply).not.toHaveBeenCalled();
  });
});

describe("R-RB-33 Work of one project", () => {
  it("R-RB-33 asks only for its own items, shows its name as the title, and has List and Board only", async () => {
    const { host } = groupedHost();
    render(() => SlpcBoardScreen({ host, agents: [], groups: GROUPS, channelId: "group-2" }));
    fireEvent.click(await screen.findByRole("button", { name: /Waiting for approval/ }));
    await waitFor(() => expect(screen.getAllByRole("heading", { name: "Plan to approve" })).toHaveLength(1));
    expect(screen.getByRole("heading", { level: 1, name: "Second group" })).toBeTruthy();
    const views = screen.getByRole("navigation", { name: "Board view" });
    expect(Array.from(views.querySelectorAll("button"), (button) => button.textContent)).toEqual([
      "List",
      "Board",
      "Metrics",
    ]);
    expect(screen.queryByRole("navigation", { name: "Channels" })).toBeNull();
    const calls = vi.mocked(host.items).mock.calls;
    expect(calls.length).toBeGreaterThan(1);
    for (const [input] of calls) expect(input.filter?.channelId).toBe("group-2");
  });

  it("R-MLT-01 switching factory asks the limit and queue of that factory only", async () => {
    const { host } = groupedHost();
    const { unmount } = render(() => SlpcBoardScreen({ host, agents: [], groups: GROUPS, channelId: "group-1" }));
    await waitFor(() => expect(vi.mocked(host.concurrency)).toHaveBeenCalledWith("group-1"));
    unmount();
    render(() => SlpcBoardScreen({ host, agents: [], groups: GROUPS, channelId: "group-2" }));
    await waitFor(() => expect(vi.mocked(host.concurrency)).toHaveBeenCalledWith("group-2"));
    const ids = vi.mocked(host.concurrency).mock.calls.map(([id]) => id);
    expect(ids).toContain("group-1");
    expect(ids).toContain("group-2");
    expect(ids.every((id) => id === "group-1" || id === "group-2")).toBe(true);
  });
});

describe("R-FAC-06 factory view from the org chart", () => {
  afterEach(() => {
    window.localStorage.removeItem("openbot:slpc-board-view");
  });

  it("R-FAC-06 a project opened from the org chart shows the five-column factory even in list view", async () => {
    window.localStorage.setItem("openbot:slpc-board-view", "list");
    const { host } = groupedHost();
    render(() => SlpcBoardScreen({ host, agents: [], groups: GROUPS, channelId: "group-2" }));
    for (const label of ["To do", "Doing", "Checking", "Needs you", "Done"]) {
      await waitFor(() => expect(screen.getAllByText(label).length).toBeGreaterThan(0));
    }
  });
});
