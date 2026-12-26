import type { SlpcListItem, SlpcState } from "@brewbot/contracts/ipc";
import { cleanup, fireEvent, render, screen, waitFor } from "@solidjs/testing-library";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SlpcBoardColumns, type SlpcBoardColumnsProps } from "./SlpcBoardColumns";
import { canMoveTo, moveCard, type SlpcBoardColumn, visibleBoardColumns } from "./slpc-board-model";

afterEach(() => cleanup());

function makeItem(patch: Partial<SlpcListItem> & Pick<SlpcListItem, "id" | "state">): SlpcListItem {
  return {
    type: "Task",
    title: `Task ${patch.id}`,
    description: "",
    acceptanceCriteria: "",
    priority: "P2",
    severity: null,
    parentId: null,
    assigneeAgentId: null,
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
    allowedNextStates: ["Active", "Removed"],
    ...patch,
  };
}

function column(state: SlpcState, items: SlpcListItem[], total = items.length): SlpcBoardColumn {
  return { state, items, total, page: 1, loading: false };
}

function props(patch: Partial<SlpcBoardColumnsProps> = {}): SlpcBoardColumnsProps {
  return {
    columns: [],
    agents: [],
    groups: [{ id: "group-a", name: "Group A" }],
    onSelectItem: vi.fn(),
    onMove: vi.fn(),
    onLoadMore: vi.fn(),
    onDelete: vi.fn(),
    ...patch,
  };
}

function columnEl(state: SlpcState): HTMLElement {
  const el = document.querySelector<HTMLElement>(`[data-board-state="${state}"]`);
  if (!el) throw new Error(`no column ${state}`);
  return el;
}

function cardButton(title: string): HTMLButtonElement {
  const button = screen.getByText(title).closest("button");
  if (!button) throw new Error(`no card ${title}`);
  return button;
}

function stubHover(state: SlpcState | null): void {
  document.elementFromPoint = vi.fn(() => (state === null ? document.body : columnEl(state)));
}

function pointer(type: string, clientX: number, clientY: number): void {
  window.dispatchEvent(new MouseEvent(type, { clientX, clientY, bubbles: true, button: 0 }));
}

function dragCard(title: string, to: { x: number; y: number }, hover: SlpcState | null): void {
  const card = cardButton(title);
  fireEvent.pointerDown(card, { button: 0, clientX: 10, clientY: 10 });
  stubHover(hover);
  pointer("pointermove", 10 + 20, 10 + 20);
  pointer("pointerup", to.x, to.y);
}

describe("SlpcBoardColumns", () => {
  it("renders one column per state with its count and the cards", () => {
    const item = makeItem({ id: 7, state: "New", title: "Board card", childTotal: 3, childDone: 1 });
    render(() =>
      SlpcBoardColumns(
        props({
          columns: [column("New", [item], 1), column("Active", [], 0), column("Closed", [], 0)],
        }),
      ),
    );

    expect(columnEl("New").textContent).toContain("Board card");
    expect(columnEl("New").textContent).toContain("#7");
    expect(columnEl("New").textContent).toContain("Group A");
    expect(columnEl("Active").textContent).toContain("No items");
    expect(screen.queryByRole("button", { name: "Load more" })).toBeNull();
  });

  it("offers Load more only while a column has unloaded items, and asks for that state", () => {
    const onLoadMore = vi.fn();
    render(() =>
      SlpcBoardColumns(
        props({
          columns: [column("New", [makeItem({ id: 1, state: "New" })], 3)],
          onLoadMore,
        }),
      ),
    );

    fireEvent.click(screen.getByRole("button", { name: "Load more" }));

    expect(onLoadMore).toHaveBeenCalledWith("New");
  });

  it("a click without a drag opens the item", () => {
    const onSelectItem = vi.fn();
    const onMove = vi.fn();
    render(() =>
      SlpcBoardColumns(
        props({
          columns: [column("New", [makeItem({ id: 5, state: "New", title: "Click me" })])],
          onSelectItem,
          onMove,
        }),
      ),
    );

    fireEvent.click(cardButton("Click me"));

    expect(onSelectItem).toHaveBeenCalledWith(5);
    expect(onMove).not.toHaveBeenCalled();
  });

  it("dropping on an allowed column moves the card, dropping on a refused column does nothing", () => {
    const onMove = vi.fn();
    const item = makeItem({ id: 9, state: "New", title: "Drag me", allowedNextStates: ["Active"] });
    render(() =>
      SlpcBoardColumns(props({ columns: [column("New", [item]), column("Active", []), column("Closed", [])], onMove })),
    );

    dragCard("Drag me", { x: 30, y: 30 }, "Active");
    expect(onMove).toHaveBeenLastCalledWith(item, "Active");

    dragCard("Drag me", { x: 30, y: 30 }, "Closed");
    expect(onMove).toHaveBeenCalledTimes(1);
  });

  it("dims the refused columns and highlights the accepting ones while dragging", async () => {
    const item = makeItem({ id: 9, state: "New", title: "Drag me", allowedNextStates: ["Active"] });
    render(() =>
      SlpcBoardColumns(props({ columns: [column("New", [item]), column("Active", []), column("Closed", [])] })),
    );
    const card = cardButton("Drag me");
    fireEvent.pointerDown(card, { button: 0, clientX: 10, clientY: 10 });
    stubHover("Active");
    pointer("pointermove", 40, 40);

    await waitFor(() => expect(columnEl("Active").dataset.accept).toBe("yes"));
    expect(columnEl("Active").hasAttribute("data-over")).toBe(true);
    expect(columnEl("Closed").dataset.accept).toBe("no");

    pointer("pointerup", 40, 40);
    await waitFor(() => expect(columnEl("Closed").dataset.accept).toBeUndefined());
  });

  it("Escape cancels a drag", async () => {
    const onMove = vi.fn();
    const item = makeItem({ id: 9, state: "New", title: "Escape me", allowedNextStates: ["Active"] });
    render(() => SlpcBoardColumns(props({ columns: [column("New", [item]), column("Active", [])], onMove })));
    const card = cardButton("Escape me");
    fireEvent.pointerDown(card, { button: 0, clientX: 10, clientY: 10 });
    stubHover("Active");
    pointer("pointermove", 40, 40);
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    pointer("pointerup", 40, 40);

    expect(onMove).not.toHaveBeenCalled();
    await waitFor(() => expect(columnEl("Active").dataset.accept).toBeUndefined());
  });

  it("the card menu offers Move to for each allowed state and Delete", async () => {
    const onMove = vi.fn();
    const onDelete = vi.fn();
    const item = makeItem({ id: 4, state: "New", title: "Menu card", allowedNextStates: ["Active", "Removed"] });
    render(() => SlpcBoardColumns(props({ columns: [column("New", [item])], onMove, onDelete })));

    const trigger = screen.getByRole("button", { name: "Item actions" });
    fireEvent.keyDown(trigger, { key: "Enter" });
    fireEvent.keyDown(await screen.findByRole("menuitem", { name: "Move to Active" }), { key: "Enter" });

    expect(onMove).toHaveBeenCalledWith(item, "Active");
    fireEvent.keyDown(trigger, { key: "Enter" });
    fireEvent.keyDown(await screen.findByRole("menuitem", { name: "Delete" }), { key: "Enter" });
    expect(onDelete).toHaveBeenCalledWith(item);
  });
});

describe("slpc board model", () => {
  it("canMoveTo allows the listed states and the approval start state for an item awaiting approval", () => {
    const awaiting = makeItem({ id: 1, state: "New", approvedAt: null, allowedNextStates: ["Removed"] });

    expect(canMoveTo(awaiting, "Active")).toBe(true);
    expect(canMoveTo(awaiting, "Closed")).toBe(false);
    expect(canMoveTo(makeItem({ id: 2, state: "New", allowedNextStates: ["Active"] }), "Active")).toBe(true);
    expect(canMoveTo(makeItem({ id: 3, state: "New", allowedNextStates: ["Active"] }), "New")).toBe(false);
  });

  it("moveCard moves a card and keeps the counts", () => {
    const card = makeItem({ id: 1, state: "New" });
    const before = [column("New", [card], 1), column("Active", [], 0)];
    const after = moveCard(before, 1, "New", "Active", { ...card, state: "Active", allowedNextStates: [] });

    expect(after[0]?.items).toEqual([]);
    expect(after[0]?.total).toBe(0);
    expect(after[1]?.items.map((item) => item.id)).toEqual([1]);
    expect(after[1]?.total).toBe(1);
    expect(moveCard(after, 1, "Active", "New", card)[0]?.items.map((item) => item.id)).toEqual([1]);
  });

  it("hides an empty Removed column", () => {
    const columns = [column("New", []), column("Removed", [], 0)];

    expect(visibleBoardColumns(columns).map((entry) => entry.state)).toEqual(["New"]);
    expect(visibleBoardColumns([column("Removed", [makeItem({ id: 1, state: "Removed" })], 1)])).toHaveLength(1);
  });

  it("R-RB-20 Drop item moves the item to Removed through its own action, apart from Delete", async () => {
    const onMove = vi.fn();
    const onDrop = vi.fn();
    const onDelete = vi.fn();
    const item = makeItem({ id: 5, state: "New", title: "Drop card", allowedNextStates: ["Active", "Removed"] });
    render(() => SlpcBoardColumns(props({ columns: [column("New", [item])], onMove, onDrop, onDelete })));

    const trigger = screen.getByRole("button", { name: "Item actions" });
    fireEvent.keyDown(trigger, { key: "Enter" });
    expect(screen.queryByRole("menuitem", { name: "Move to Removed" })).toBeNull();
    fireEvent.keyDown(await screen.findByRole("menuitem", { name: "Drop item" }), { key: "Enter" });

    expect(onDrop).toHaveBeenCalledWith(item);
    expect(onMove).not.toHaveBeenCalled();
    expect(onDelete).not.toHaveBeenCalled();
  });

  it("R-RB-20 no Drop item when Removed is not an allowed next state", async () => {
    const item = makeItem({ id: 6, state: "New", title: "Keep card", allowedNextStates: ["Active"] });
    render(() => SlpcBoardColumns(props({ columns: [column("New", [item])], onDrop: vi.fn() })));

    fireEvent.keyDown(screen.getByRole("button", { name: "Item actions" }), { key: "Enter" });
    expect(await screen.findByRole("menuitem", { name: "Delete" })).toBeTruthy();
    expect(screen.queryByRole("menuitem", { name: "Drop item" })).toBeNull();
  });

  it("R-RB-23 a card of an interrupted task shows the Interrupted flag", () => {
    const item = makeItem({ id: 11, state: "Active", title: "Paused card", interruptedTaskId: "task-child" });
    render(() => SlpcBoardColumns(props({ columns: [column("Active", [item])] })));

    expect(screen.getByText("Interrupted")).toBeTruthy();
  });
});
