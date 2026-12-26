import type { SlpcItemsInput, SlpcListItem, SlpcState } from "@brewbot/contracts/ipc";
import { EMPTY_SLPC_FILTER, type SlpcBoardColumn } from "@brewbot/ui/features/slpc-board/slpc-board-model";
import { describe, expect, it, vi } from "vitest";
import { createSlpcBoardColumns } from "./slpc-board-columns";

const PAGE = 2;

function row(id: number, state: SlpcState): SlpcListItem {
  return {
    id,
    type: "Task",
    title: `Task ${id}`,
    description: "",
    acceptanceCriteria: "",
    state,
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
    allowedNextStates: ["Active"],
  };
}

function fakePort(rows: SlpcListItem[]) {
  const listeners = new Set<() => void>();
  const inputs: SlpcItemsInput[] = [];
  return {
    inputs,
    emit: () => {
      for (const listener of listeners) listener();
    },
    port: {
      items: vi.fn(async (input: SlpcItemsInput) => {
        inputs.push(input);
        const state = input.filter?.state;
        const matched = rows.filter((candidate) => state === undefined || candidate.state === state);
        const page = input.page ?? 1;
        return { items: matched.slice((page - 1) * PAGE, page * PAGE), total: matched.length, page };
      }),
      onChanged: (listener: () => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    },
  };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function column(columns: () => readonly SlpcBoardColumn[], state: SlpcState): SlpcBoardColumn {
  const found = columns().find((candidate) => candidate.state === state);
  if (!found) throw new Error(`no column ${state}`);
  return found;
}

describe("createSlpcBoardColumns", () => {
  it("loads every board state with its own state filter, and Removed too", async () => {
    const fake = fakePort([row(1, "New"), row(2, "New"), row(3, "New"), row(4, "Active")]);
    const board = createSlpcBoardColumns(
      fake.port,
      () => EMPTY_SLPC_FILTER,
      () => true,
    );
    await board.reload();

    const states = fake.inputs.map((input) => input.filter?.state);
    expect(states).toEqual(
      expect.arrayContaining(["New", "Accepted", "Active", "Blocked", "Resolved", "Closed", "Removed"]),
    );
    expect(column(board.columns, "New").items.map((item) => item.id)).toEqual([1, 2]);
    expect(column(board.columns, "New").total).toBe(3);
    expect(column(board.columns, "Active").items.map((item) => item.id)).toEqual([4]);
    board.dispose();
  });

  it("Load more appends the next page without duplicates", async () => {
    const fake = fakePort([row(1, "New"), row(2, "New"), row(3, "New")]);
    const board = createSlpcBoardColumns(
      fake.port,
      () => EMPTY_SLPC_FILTER,
      () => true,
    );
    await board.reload();

    await board.loadMore("New");

    expect(column(board.columns, "New").items.map((item) => item.id)).toEqual([1, 2, 3]);
    expect(column(board.columns, "New").page).toBe(2);
    expect(fake.inputs.at(-1)).toMatchObject({ filter: { state: "New" }, page: 2 });
    board.dispose();
  });

  it("an optimistic move goes back to its column and shows the error when the change is refused", async () => {
    const fake = fakePort([row(1, "New")]);
    const board = createSlpcBoardColumns(
      fake.port,
      () => EMPTY_SLPC_FILTER,
      () => true,
    );
    await board.reload();
    const item = column(board.columns, "New").items[0];
    if (!item) throw new Error("no card");

    const pending = board.move(item, "Active", () => Promise.reject(new Error("refused")));

    expect(column(board.columns, "Active").items.map((candidate) => candidate.id)).toEqual([1]);
    expect(column(board.columns, "New").items).toEqual([]);
    await pending;
    expect(column(board.columns, "New").items.map((candidate) => candidate.id)).toEqual([1]);
    expect(column(board.columns, "Active").items).toEqual([]);
    expect(board.error()).toEqual(new Error("refused"));
    board.dispose();
  });

  it("drops a Load more answer that arrives after the channel changed", async () => {
    const fake = fakePort([row(1, "New"), row(2, "New"), row(3, "New")]);
    let release = (): void => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const port = {
      ...fake.port,
      items: async (input: SlpcItemsInput) => {
        if (input.page === 2) await held;
        return fake.port.items(input);
      },
    };
    let current = EMPTY_SLPC_FILTER;
    const board = createSlpcBoardColumns(
      port,
      () => current,
      () => true,
    );
    await board.reload();

    const more = board.loadMore("New");
    current = { ...EMPTY_SLPC_FILTER, channelId: "group-b" };
    await board.reload();
    release();
    await more;

    expect(column(board.columns, "New").items.map((item) => item.id)).toEqual([1, 2]);
    expect(column(board.columns, "New").loading).toBe(false);
    board.dispose();
  });

  it("reloads when the board changes", async () => {
    const fake = fakePort([row(1, "New")]);
    const board = createSlpcBoardColumns(
      fake.port,
      () => EMPTY_SLPC_FILTER,
      () => true,
    );
    await board.reload();
    const before = fake.inputs.length;

    fake.emit();
    await flush();

    expect(fake.inputs.length).toBeGreaterThan(before);
    board.dispose();
  });
});

describe("board columns after a failed read", () => {
  it("clears the error when the next read works", async () => {
    const fake = fakePort([row(1, "Active")]);
    const read = fake.port.items.getMockImplementation();
    fake.port.items.mockImplementation(() => Promise.reject(new Error("offline")));
    const board = createSlpcBoardColumns(
      fake.port,
      () => EMPTY_SLPC_FILTER,
      () => true,
    );
    await board.reload();
    await flush();
    expect(board.error()).toBeDefined();
    if (read) fake.port.items.mockImplementation(read);
    await board.reload();
    await flush();

    expect(board.error()).toBeUndefined();
    expect(column(board.columns, "Active").items).toHaveLength(1);
    board.dispose();
  });
});
