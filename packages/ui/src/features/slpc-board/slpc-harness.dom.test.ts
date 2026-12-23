import type { SlpcItemDetail, SlpcListItem, SlpcState, SlpcWorkItem } from "@brewbot/contracts/ipc";
import { fireEvent, render, screen, within } from "@solidjs/testing-library";
import { describe, expect, it, vi } from "vitest";
import { SlpcBoardView, type SlpcBoardViewProps } from "./SlpcBoardView";
import { SlpcSheet } from "./SlpcSheet";
import { EMPTY_SLPC_FILTER, type SlpcBoardAgent, type SlpcBoardFilter } from "./slpc-board-model";

const AGENT: SlpcBoardAgent = {
  id: "agent-1",
  name: "Agent demo",
  avatarSeed: "seed-1",
  avatarHue: null,
  avatarColor: null,
  avatarUrl: null,
};

const EMPTY_COUNTS: Record<SlpcState, number> = {
  New: 0,
  Accepted: 0,
  Active: 0,
  Resolved: 0,
  Closed: 0,
  Blocked: 0,
  Removed: 0,
};

const GROUPS = [
  { id: "group-1", name: "Demo group" },
  { id: "group-2", name: "Second group" },
];

function makeItem(patch: Partial<SlpcListItem> & Pick<SlpcWorkItem, "id" | "type" | "title">): SlpcListItem {
  return {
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
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    childTotal: 0,
    childDone: 0,
    allowedNextStates: [],
    ...patch,
  };
}

function props(patch: Partial<SlpcBoardViewProps> = {}): SlpcBoardViewProps {
  return {
    stateCounts: EMPTY_COUNTS,
    pendingApproval: 0,
    items: [],
    total: 0,
    page: 1,
    filter: EMPTY_SLPC_FILTER,
    agents: [AGENT],
    groups: GROUPS,
    parents: [],
    status: "ready",
    onRetry: vi.fn(),
    onFilterChange: vi.fn(),
    onPage: vi.fn(),
    onSelectItem: vi.fn(),
    ...patch,
  };
}

describe("R-SW-19 Harness page states", () => {
  it("R-SW-19 titles the page Harness and shows the first-use state with its two buttons", async () => {
    const onNewRequest = vi.fn();
    const onNewChannel = vi.fn();
    render(() => SlpcBoardView(props({ onNewRequest, onNewChannel })));
    expect(screen.getByRole("heading", { level: 1, name: "Harness" })).toBeTruthy();
    expect(await screen.findByRole("heading", { level: 2, name: "No work in Harness yet" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "New channel" }));
    fireEvent.click(screen.getByRole("button", { name: "New request" }));
    expect(onNewChannel).toHaveBeenCalledTimes(1);
    expect(onNewRequest).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("No work items match")).toBeNull();
  });

  it("R-SW-19 hides the New channel button when no opener is given", async () => {
    render(() => SlpcBoardView(props({ onNewRequest: vi.fn() })));
    expect(await screen.findByRole("button", { name: "New request" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "New channel" })).toBeNull();
  });

  it("R-SW-19 keeps the no-match text for an active filter and not the first-use state", async () => {
    render(() => SlpcBoardView(props({ filter: { ...EMPTY_SLPC_FILTER, channelId: "group-1" } })));
    expect(await screen.findByText("No work items match")).toBeTruthy();
    expect(screen.queryByText("No work in Harness yet")).toBeNull();
  });

  it("R-SW-19 shows 100 items in one scrollable list", async () => {
    const items = Array.from({ length: 100 }, (_, index) =>
      makeItem({ id: index + 1, type: "Task", title: `Demo task ${index + 1}` }),
    );
    render(() => SlpcBoardView(props({ items, total: 100 })));
    const list = within(await screen.findByRole("list", { name: "Work items" }));
    expect(list.getAllByRole("button").filter((button) => button.className.includes("slpc-item"))).toHaveLength(100);
  });

  it("R-SW-19 shows the loading and error states with text for a screen reader", async () => {
    const { unmount } = render(() => SlpcBoardView(props({ status: "loading" })));
    expect(await screen.findByRole("status")).toBeTruthy();
    unmount();
    render(() => SlpcBoardView(props({ status: "error", error: new Error("boom") })));
    expect(await screen.findByRole("alert")).toBeTruthy();
  });
});

describe("R-SW-19 state counts", () => {
  it("R-SW-19 shows All first, selected with aria-pressed, and no waiting chip when nothing waits", async () => {
    render(() => SlpcBoardView(props({ stateCounts: { ...EMPTY_COUNTS, New: 2, Active: 1 } })));
    const all = await screen.findByRole("button", { name: /^All(?! channels)/ });
    expect(all.getAttribute("aria-pressed")).toBe("true");
    expect(within(all).getByText("3")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Waiting for approval/ })).toBeNull();
  });

  it("R-SW-19 puts Waiting for approval first when items wait, and a press filters to approval", async () => {
    const onFilterChange = vi.fn();
    render(() =>
      SlpcBoardView(props({ pendingApproval: 4, onFilterChange, stateCounts: { ...EMPTY_COUNTS, New: 4 } })),
    );
    const waiting = await screen.findByRole("button", { name: /Waiting for approval/ });
    expect(within(waiting).getByText("4")).toBeTruthy();
    fireEvent.click(waiting);
    expect(onFilterChange).toHaveBeenLastCalledWith({ ...EMPTY_SLPC_FILTER, approval: true });
  });

  it("R-SW-19 clears the state and approval filters when All is pressed and keeps the others", async () => {
    const onFilterChange = vi.fn();
    const filter: SlpcBoardFilter = { ...EMPTY_SLPC_FILTER, state: "Blocked", approval: true, text: "login" };
    render(() => SlpcBoardView(props({ filter, onFilterChange, pendingApproval: 1 })));
    fireEvent.click(await screen.findByRole("button", { name: /^All(?! channels)/ }));
    expect(onFilterChange).toHaveBeenLastCalledWith({ ...filter, state: null, approval: false });
  });
});

describe("R-SW-11 group, parent and attention", () => {
  it("R-SW-11 names the group of a row, and shows a warning on an Active item whose task failed", async () => {
    const failed = makeItem({
      id: 5,
      type: "Task",
      title: "Failed task",
      state: "Active",
      channelId: "group-2",
      taskOutcome: "failed",
    });
    render(() => SlpcBoardView(props({ items: [failed], total: 1 })));
    const list = within(await screen.findByRole("list", { name: "Work items" }));
    expect(list.getByText("Second group")).toBeTruthy();
    expect(list.getByText("Failed")).toBeTruthy();
  });

  it("R-SW-11 shows no warning for a cancelled item that is not Active", async () => {
    const closed = makeItem({ id: 6, type: "Task", title: "Done task", state: "Closed", taskOutcome: "cancelled" });
    render(() => SlpcBoardView(props({ items: [closed], total: 1 })));
    const list = within(await screen.findByRole("list", { name: "Work items" }));
    expect(list.queryByText("Cancelled")).toBeNull();
  });

  it("R-SW-11 offers the parent filter in the toolbar under their names", async () => {
    render(() => SlpcBoardView(props({ stateCounts: { ...EMPTY_COUNTS, New: 1 } })));
    expect(await screen.findByRole("button", { name: "Parent" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Assignee" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Type" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Role" })).toBeTruthy();
  });
});

function sheetDetail(item: SlpcWorkItem, children: SlpcWorkItem[] = []): SlpcItemDetail {
  return { item, activity: [], interventions: [], children, allowedNextStates: [] };
}

describe("R-SW-11 item detail links", () => {
  const TASK = makeItem({
    id: 9,
    type: "Task",
    title: "Task with a root",
    state: "Active",
    channelId: "group-1",
    rootTaskId: "root-1",
    approvedAt: "2026-12-02T09:00:00.000Z",
    approvedBy: "Demo person",
  });

  it("R-SW-11 keeps the parent selected when the board page does not hold it", async () => {
    render(() =>
      SlpcSheet({
        detail: sheetDetail(makeItem({ id: 9, type: "Task", title: "Child", parentId: 77 })),
        agents: [AGENT],
        parents: [],
        busy: false,
        onClose: vi.fn(),
        onApply: vi.fn(),
      }),
    );
    expect(await screen.findByDisplayValue("#77")).toBeTruthy();
  });

  it("R-SW-11 Open group calls the group handler with the item's group", async () => {
    const onOpenGroup = vi.fn();
    render(() =>
      SlpcSheet({
        detail: sheetDetail(TASK),
        agents: [AGENT],
        parents: [],
        groups: GROUPS,
        busy: false,
        onClose: vi.fn(),
        onApply: vi.fn(),
        onOpenGroup,
        onOpenTask: vi.fn(),
      }),
    );
    expect(screen.getByText("Demo group")).toBeTruthy();
    fireEvent.click(await screen.findByRole("button", { name: "Open group" }));
    expect(onOpenGroup).toHaveBeenCalledWith("group-1");
  });

  it("R-SW-11 Open task calls the task handler with the group and the root task", async () => {
    const onOpenTask = vi.fn();
    render(() =>
      SlpcSheet({
        detail: sheetDetail(TASK),
        agents: [AGENT],
        parents: [],
        groups: GROUPS,
        busy: false,
        onClose: vi.fn(),
        onApply: vi.fn(),
        onOpenGroup: vi.fn(),
        onOpenTask,
      }),
    );
    fireEvent.click(await screen.findByRole("button", { name: "Open task" }));
    expect(onOpenTask).toHaveBeenCalledWith("group-1", "root-1");
  });

  it("R-SW-11 hides Open task when the item has no root task", async () => {
    const plain = makeItem({ id: 10, type: "Task", title: "No root", channelId: "group-1" });
    render(() =>
      SlpcSheet({
        detail: sheetDetail(plain),
        agents: [AGENT],
        parents: [],
        busy: false,
        onClose: vi.fn(),
        onApply: vi.fn(),
        onOpenGroup: vi.fn(),
        onOpenTask: vi.fn(),
      }),
    );
    expect(await screen.findByRole("button", { name: "Open group" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Open task" })).toBeNull();
  });

  it("R-SW-11 shows who approved the item and when", async () => {
    render(() =>
      SlpcSheet({
        detail: sheetDetail(TASK),
        agents: [AGENT],
        parents: [],
        busy: false,
        onClose: vi.fn(),
        onApply: vi.fn(),
      }),
    );
    expect(await screen.findByText(/Approved by Demo person on/)).toBeTruthy();
  });

  it("R-SW-11 warns on a failed task that is still Active", async () => {
    const failed = makeItem({
      id: 11,
      type: "Task",
      title: "Failed child",
      state: "Active",
      taskOutcome: "failed",
      channelId: "group-1",
    });
    render(() =>
      SlpcSheet({
        detail: sheetDetail(failed),
        agents: [AGENT],
        parents: [],
        busy: false,
        onClose: vi.fn(),
        onApply: vi.fn(),
      }),
    );
    expect(await screen.findByText(/The task failed while the item is still Active/)).toBeTruthy();
  });

  it("R-SW-11 shows how many children of a goal are done", async () => {
    const goal = makeItem({ id: 12, type: "Epic", title: "Goal", goal: true, channelId: "group-1" });
    const done = makeItem({ id: 13, type: "Task", title: "Done child", state: "Closed", parentId: 12 });
    const open = makeItem({ id: 14, type: "Task", title: "Open child", state: "New", parentId: 12 });
    render(() =>
      SlpcSheet({
        detail: sheetDetail(goal, [done, open]),
        agents: [AGENT],
        parents: [],
        busy: false,
        onClose: vi.fn(),
        onApply: vi.fn(),
      }),
    );
    expect(await screen.findByText("1 of 2 done")).toBeTruthy();
  });
});

describe("R-SW-11 work by channel", () => {
  it("R-SW-11 picks a channel tab and sends its id, and All channels sends null", async () => {
    const onFilterChange = vi.fn();
    const filter = { ...EMPTY_SLPC_FILTER, channelId: "group-1" };
    render(() => SlpcBoardView(props({ filter, onFilterChange })));
    const tabs = within(await screen.findByRole("navigation", { name: "Channels" }));
    expect(tabs.getByRole("button", { name: "Demo group" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(tabs.getByRole("button", { name: "Second group" }));
    expect(onFilterChange).toHaveBeenLastCalledWith({ ...EMPTY_SLPC_FILTER, channelId: "group-2" });
    fireEvent.click(tabs.getByRole("button", { name: "All channels" }));
    expect(onFilterChange).toHaveBeenLastCalledWith(EMPTY_SLPC_FILTER);
  });

  it("R-SW-11 lists items under their channel, and items with no known channel last", async () => {
    const items = [
      makeItem({ id: 31, type: "Task", title: "Loose demo", channelId: "deleted" }),
      makeItem({ id: 32, type: "Task", title: "Second demo", channelId: "group-2" }),
      makeItem({ id: 33, type: "Task", title: "First demo", channelId: "group-1" }),
    ];
    render(() => SlpcBoardView(props({ items, total: 3 })));
    const list = await screen.findByRole("list", { name: "Work items" });
    const text = list.textContent ?? "";
    const order = ["Demo group", "First demo", "Second group", "Second demo", "No group", "Loose demo"];
    const places = order.map((part) => text.indexOf(part));
    expect(places).not.toContain(-1);
    expect(places).toEqual([...places].sort((left, right) => left - right));
  });
});

describe("R-SW-11 child progress on a row", () => {
  it("R-SW-11 shows done of total after the title of a parent row, and nothing for an item with no children", async () => {
    const parent = makeItem({ id: 21, type: "Epic", title: "Parent demo", childTotal: 4, childDone: 1 });
    const leaf = makeItem({ id: 22, type: "Task", title: "Leaf demo" });
    render(() => SlpcBoardView(props({ items: [parent, leaf], total: 2 })));
    const list = within(await screen.findByRole("list", { name: "Work items" }));
    expect(list.getByText("1 of 4 done")).toBeTruthy();
    expect(list.getAllByText(/done$/)).toHaveLength(1);
  });
});
