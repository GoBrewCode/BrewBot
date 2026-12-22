import type { SlpcRoom, SlpcState, SlpcType, SlpcWorkItem } from "@brewbot/contracts/ipc";
import { SLPC_STATES, SLPC_TYPES } from "@brewbot/contracts/ipc";
import { fireEvent, render, screen, within } from "@solidjs/testing-library";
import { describe, expect, it, vi } from "vitest";
import { SlpcBoardView, type SlpcBoardViewProps } from "./SlpcBoardView";
import type { SlpcBoardAgent, SlpcBoardFilter } from "./slpc-board-model";
import {
  EMPTY_SLPC_FILTER,
  hasNextPage,
  isFilterEmpty,
  pageCount,
  pickOption,
  roomProgress,
  SLPC_ROLE_BY_TYPE,
  slpcRoleOf,
  stateTone,
} from "./slpc-board-model";

function makeItem(patch: Partial<SlpcWorkItem> & Pick<SlpcWorkItem, "id" | "type" | "title">): SlpcWorkItem {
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
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    ...patch,
  };
}

const EPIC = makeItem({ id: 1, type: "Epic", title: "Epic demo" });
const ROOM: SlpcRoom = { item: EPIC, total: 4, closed: 1 };
const AGENT: SlpcBoardAgent = {
  id: "agent-1",
  name: "Agent demo",
  avatarSeed: "seed-1",
  avatarHue: null,
  avatarColor: null,
  avatarUrl: null,
};

function props(patch: Partial<SlpcBoardViewProps> = {}): SlpcBoardViewProps {
  return {
    rooms: [ROOM],
    items: [],
    total: 0,
    page: 1,
    filter: EMPTY_SLPC_FILTER,
    selectedRoomId: null,
    agents: [AGENT],
    status: "ready",
    onRetry: vi.fn(),
    onSelectRoom: vi.fn(),
    onFilterChange: vi.fn(),
    onPage: vi.fn(),
    onSelectItem: vi.fn(),
    ...patch,
  };
}

describe("R-SB-10 SLPC board UI", () => {
  it("R-SB-10 shows each room with its closed and total counts", async () => {
    render(() => SlpcBoardView(props()));
    expect(await screen.findByText("1 of 4 closed")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Epic demo/ })).toBeTruthy();
  });

  it("R-SB-10 shows the id, type, title, state, priority, role and owner of an item row", async () => {
    const task = makeItem({
      id: 7,
      type: "Task",
      title: "Task demo",
      state: "Active",
      priority: "P1",
      assigneeAgentId: "agent-1",
    });
    render(() => SlpcBoardView(props({ items: [task], total: 1 })));
    const list = within(await screen.findByRole("list", { name: "Work items" }));
    expect(list.getByText("#7")).toBeTruthy();
    expect(list.getByText("Task")).toBeTruthy();
    expect(list.getByText("Task demo")).toBeTruthy();
    expect(list.getByText("Active")).toBeTruthy();
    expect(list.getByText("P1")).toBeTruthy();
    expect(list.getByText("Peer")).toBeTruthy();
    expect(list.getByText("Agent demo")).toBeTruthy();
  });

  it("R-SB-10 shows the label of an owner who is not an agent", async () => {
    const bug = makeItem({ id: 8, type: "Bug", title: "Bug demo", assigneeLabel: "Outside tester" });
    render(() => SlpcBoardView(props({ items: [bug], total: 1 })));
    const list = within(await screen.findByRole("list", { name: "Work items" }));
    expect(list.getByText("Outside tester")).toBeTruthy();
    expect(list.getByText("QC")).toBeTruthy();
  });

  it("R-SB-10 sends the changed filter, keeping the other fields", async () => {
    const onFilterChange = vi.fn();
    const filter: SlpcBoardFilter = { ...EMPTY_SLPC_FILTER, type: "Task" };
    render(() =>
      SlpcBoardView(
        props({ filter, onFilterChange, items: [makeItem({ id: 2, type: "Task", title: "T" })], total: 1 }),
      ),
    );
    fireEvent.change(await screen.findByRole("combobox", { name: "State" }), { target: { value: "Closed" } });
    expect(onFilterChange).toHaveBeenLastCalledWith({ ...filter, state: "Closed" });
    fireEvent.input(screen.getByRole("searchbox"), { target: { value: "login" } });
    expect(onFilterChange).toHaveBeenLastCalledWith({ ...filter, text: "login" });
  });

  it("R-SB-10 shows an empty state when no item matches", async () => {
    render(() => SlpcBoardView(props()));
    expect(await screen.findByText("No work items match")).toBeTruthy();
  });

  it("R-SB-10 shows a loading state while the board loads", async () => {
    render(() => SlpcBoardView(props({ status: "loading" })));
    expect(await screen.findByText("Loading the board…")).toBeTruthy();
  });

  it("R-SB-10 shows an error with a retry button that calls onRetry", async () => {
    const onRetry = vi.fn();
    render(() => SlpcBoardView(props({ status: "error", error: new Error("boom"), onRetry })));
    expect(await screen.findByRole("alert")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("R-SB-10 selects a room, and the all-items entry clears the selection", async () => {
    const onSelectRoom = vi.fn();
    render(() => SlpcBoardView(props({ onSelectRoom, selectedRoomId: 1 })));
    fireEvent.click(await screen.findByRole("button", { name: /Epic demo/ }));
    expect(onSelectRoom).toHaveBeenLastCalledWith(1);
    fireEvent.click(screen.getByRole("button", { name: "All items" }));
    expect(onSelectRoom).toHaveBeenLastCalledWith(null);
  });

  it("R-SB-10 pages the list when there are more than 50 items", async () => {
    const onPage = vi.fn();
    const items = [makeItem({ id: 3, type: "Task", title: "Row" })];
    render(() => SlpcBoardView(props({ items, total: 120, page: 2, onPage })));
    expect(await screen.findByText("Page 2 of 3")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Next page" }));
    expect(onPage).toHaveBeenCalledWith(3);
  });
});

describe("R-SB-10 slpc-board-model", () => {
  it("R-SB-10 computes room progress and rounds it, with zero when the room is empty", () => {
    expect(roomProgress({ item: EPIC, total: 4, closed: 1 })).toEqual({ closed: 1, total: 4, percent: 25 });
    expect(roomProgress({ item: EPIC, total: 3, closed: 1 }).percent).toBe(33);
    expect(roomProgress({ item: EPIC, total: 0, closed: 0 }).percent).toBe(0);
  });

  it("R-SB-10 maps every type to its SLPC role", () => {
    expect(SLPC_ROLE_BY_TYPE).toEqual({
      Epic: "supervisor",
      Feature: "lead",
      "User Story": "lead",
      "Technical Story": "lead",
      Task: "peer",
      Bug: "qc",
      Testcase: "qc",
    });
    for (const type of SLPC_TYPES) expect(slpcRoleOf(type)).toBe(SLPC_ROLE_BY_TYPE[type]);
  });

  it("R-SB-10 gives every state a tone", () => {
    const tones = SLPC_STATES.map((state: SlpcState) => stateTone(state));
    expect(tones).toHaveLength(SLPC_STATES.length);
    expect(stateTone("Blocked")).toBe("danger");
    expect(stateTone("Closed")).toBe("success");
  });

  it("R-SB-10 pages by 50 and keeps at least one page", () => {
    expect(pageCount(0)).toBe(1);
    expect(pageCount(50)).toBe(1);
    expect(pageCount(51)).toBe(2);
    expect(hasNextPage(50, 1)).toBe(false);
    expect(hasNextPage(51, 1)).toBe(true);
  });

  it("R-SB-10 reads a select value back to an option or null", () => {
    expect(pickOption(SLPC_STATES, "Active")).toBe("Active");
    expect(pickOption(SLPC_STATES, "")).toBeNull();
    expect(pickOption<SlpcType>(SLPC_TYPES, "Unknown")).toBeNull();
  });

  it("R-SB-10 treats a blank text as no filter", () => {
    expect(isFilterEmpty(EMPTY_SLPC_FILTER)).toBe(true);
    expect(isFilterEmpty({ ...EMPTY_SLPC_FILTER, text: "   " })).toBe(true);
    expect(isFilterEmpty({ ...EMPTY_SLPC_FILTER, text: "x" })).toBe(false);
  });
});
