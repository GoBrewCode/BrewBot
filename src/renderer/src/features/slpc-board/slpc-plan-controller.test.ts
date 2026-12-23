import type {
  SlpcApplyResult,
  SlpcApproveInput,
  SlpcApproveResult,
  SlpcItemPage,
  SlpcItemsInput,
  SlpcWorkItem,
} from "@brewbot/contracts/ipc";
import { currentText } from "@brewbot/ui/text";
import { describe, expect, it, vi } from "vitest";
import { createSlpcPlan, type SlpcPlanPort } from "./slpc-plan-controller";

function pending(id: number, patch: Partial<SlpcWorkItem> = {}): SlpcWorkItem {
  return {
    id,
    type: "Task",
    title: `Plan task ${id}`,
    description: "",
    acceptanceCriteria: "",
    state: "New",
    priority: "P2",
    severity: null,
    parentId: 1,
    assigneeAgentId: null,
    assigneeLabel: null,
    worktreePath: null,
    worktreeBranch: null,
    specPath: null,
    channelId: "group-1",
    rootTaskId: null,
    approvedAt: null,
    approvedBy: null,
    goal: false,
    taskOutcome: null,
    qcTaskId: null,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: `2026-12-01T00:00:0${id % 10}.000Z`,
    ...patch,
  };
}

function fakePort(all: SlpcWorkItem[], pageSize = 50) {
  const items = vi.fn(async (input: SlpcItemsInput): Promise<SlpcItemPage> => {
    const page = input.page ?? 1;
    const slice = all.slice((page - 1) * pageSize, page * pageSize);
    return {
      items: slice.map((item) => ({ ...item, childTotal: 0, childDone: 0, allowedNextStates: [] })),
      total: all.length,
      page,
    };
  });
  const port: SlpcPlanPort = {
    items,
    apply: vi.fn(async (): Promise<SlpcApplyResult> => ({ itemId: null, item: null })),
    dropItem: vi.fn(async (): Promise<SlpcApplyResult> => ({ itemId: null, item: null })),
    approve: vi.fn(async (): Promise<SlpcApproveResult> => ({ items: [] })),
    askForChanges: vi.fn(async (): Promise<SlpcApplyResult> => ({ itemId: null, item: null })),
    onChanged: vi.fn(() => () => undefined),
  };
  return { port, items };
}

async function settled(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
  await new Promise((resolve) => setTimeout(resolve, 0));
}

describe("R-SW-13 plan controller", () => {
  it("R-SW-13 loads every page of the items that wait for approval in the group", async () => {
    const all = Array.from({ length: 120 }, (_, index) => pending(index + 1));
    const { port, items } = fakePort(all);
    const plan = createSlpcPlan(port, "group-1");
    await vi.waitFor(() => expect(plan.items()).toHaveLength(120));
    expect(items).toHaveBeenCalledWith({ filter: { channelId: "group-1", approval: "pending" }, page: 1 });
    expect(items).toHaveBeenCalledWith({ filter: { channelId: "group-1", approval: "pending" }, page: 3 });
    expect(plan.loading()).toBe(false);
    plan.dispose();
  });

  it("R-SW-13 approve all sends every shown item with its updatedAt and removes the approved ones", async () => {
    const all = [pending(1), pending(2)];
    const { port } = fakePort(all);
    const approve = vi.fn(
      async (input: SlpcApproveInput): Promise<SlpcApproveResult> => ({
        items: input.items.map((entry) => ({ itemId: entry.itemId, approved: true, error: null, item: null })),
      }),
    );
    port.approve = approve;
    const plan = createSlpcPlan(port, "group-1");
    await vi.waitFor(() => expect(plan.items()).toHaveLength(2));
    await plan.approve(plan.items());
    expect(approve).toHaveBeenCalledWith({
      channelId: "group-1",
      items: [
        { itemId: 1, updatedAt: all[0]?.updatedAt },
        { itemId: 2, updatedAt: all[1]?.updatedAt },
      ],
    });
    expect(plan.items()).toHaveLength(0);
    plan.dispose();
  });

  it("R-SW-13 a refused item stays in the plan with its reason and the others leave", async () => {
    const all = [pending(1), pending(2)];
    const { port } = fakePort(all);
    port.approve = vi.fn(
      async (): Promise<SlpcApproveResult> => ({
        items: [
          { itemId: 1, approved: true, error: null, item: null },
          { itemId: 2, approved: false, error: "error.slpc.assignee", item: null },
        ],
      }),
    );
    const plan = createSlpcPlan(port, "group-1");
    await vi.waitFor(() => expect(plan.items()).toHaveLength(2));
    await plan.approve(plan.items());
    expect(plan.items().map((item) => item.id)).toEqual([2]);
    expect(plan.rowErrors()[2]).toBe(currentText().sourceText("error.slpc.assignee"));
    plan.dispose();
  });

  it("R-SW-13 an item that changed after it was read is shown with its new text and asks for a review", async () => {
    const all = [pending(1)];
    const { port } = fakePort(all);
    const changed = pending(1, { title: "Changed by the lead", updatedAt: "2026-12-05T00:00:00.000Z" });
    port.approve = vi.fn(
      async (): Promise<SlpcApproveResult> => ({
        items: [{ itemId: 1, approved: false, error: "error.slpc.changed", item: changed }],
      }),
    );
    const plan = createSlpcPlan(port, "group-1");
    await vi.waitFor(() => expect(plan.items()).toHaveLength(1));
    await plan.approve(plan.items());
    expect(plan.items()[0]?.title).toBe("Changed by the lead");
    expect(plan.rowErrors()[1]).toBe(currentText().sourceText("error.slpc.changed"));
    plan.dispose();
  });

  it("R-SW-13 edit then approve sends the updatedAt that the edit returned", async () => {
    const all = [pending(1)];
    const { port } = fakePort(all);
    const edited = pending(1, { title: "Edited", updatedAt: "2026-12-06T00:00:00.000Z" });
    port.apply = vi.fn(async (): Promise<SlpcApplyResult> => ({ itemId: 1, item: edited }));
    const approve = vi.fn(
      async (input: SlpcApproveInput): Promise<SlpcApproveResult> => ({
        items: input.items.map((entry) => ({ itemId: entry.itemId, approved: true, error: null, item: null })),
      }),
    );
    port.approve = approve;
    const plan = createSlpcPlan(port, "group-1");
    await vi.waitFor(() => expect(plan.items()).toHaveLength(1));
    const saved = await plan.edit(pending(1), {
      title: "Edited",
      acceptanceCriteria: "",
      assigneeAgentId: null,
      assigneeLabel: "",
    });
    expect(saved).toBe(true);
    await plan.approve(plan.items());
    expect(approve).toHaveBeenCalledWith({ channelId: "group-1", items: [{ itemId: 1, updatedAt: edited.updatedAt }] });
    plan.dispose();
  });

  it("R-SW-13 an edit with no change sends nothing", async () => {
    const all = [pending(1)];
    const { port } = fakePort(all);
    const plan = createSlpcPlan(port, "group-1");
    await vi.waitFor(() => expect(plan.items()).toHaveLength(1));
    const saved = await plan.edit(pending(1), {
      title: "Plan task 1",
      acceptanceCriteria: "",
      assigneeAgentId: null,
      assigneeLabel: "",
    });
    expect(saved).toBe(true);
    expect(port.apply).not.toHaveBeenCalled();
    plan.dispose();
  });

  it("R-SW-13 a failed edit keeps the row and shows the reason", async () => {
    const all = [pending(1)];
    const { port } = fakePort(all);
    port.apply = vi.fn(async () => {
      throw new Error("The change could not be saved.");
    });
    const plan = createSlpcPlan(port, "group-1");
    await vi.waitFor(() => expect(plan.items()).toHaveLength(1));
    const saved = await plan.edit(pending(1), {
      title: "Other",
      acceptanceCriteria: "",
      assigneeAgentId: null,
      assigneeLabel: "",
    });
    expect(saved).toBe(false);
    expect(plan.rowErrors()[1]).toBe("The change could not be saved.");
    expect(plan.items()).toHaveLength(1);
    plan.dispose();
  });

  it("R-SW-13 remove drops the item, and a refused remove keeps it with the reason", async () => {
    const all = [pending(1), pending(2)];
    const { port } = fakePort(all);
    const plan = createSlpcPlan(port, "group-1");
    await vi.waitFor(() => expect(plan.items()).toHaveLength(2));
    await plan.remove(pending(1));
    expect(plan.items().map((item) => item.id)).toEqual([2]);
    port.dropItem = vi.fn(async () => {
      throw new Error("Harness refused this field value.");
    });
    await plan.remove(pending(2));
    expect(plan.items().map((item) => item.id)).toEqual([2]);
    expect(plan.rowErrors()[2]).toBe("Harness refused this field value.");
    plan.dispose();
  });

  it("R-SW-13 ask for changes sends the text to the group and reports success", async () => {
    const { port } = fakePort([]);
    const plan = createSlpcPlan(port, "group-1");
    await settled();
    expect(await plan.askForChanges("Split task 3")).toBe(true);
    expect(port.askForChanges).toHaveBeenCalledWith({ channelId: "group-1", text: "Split task 3" });
    expect(plan.notice()).toBe("Sent to the lead.");
    plan.dispose();
  });

  it("R-SW-13 a second write while one is busy sends nothing", async () => {
    const all = [pending(1)];
    const { port } = fakePort(all);
    let release: () => void = () => undefined;
    port.approve = vi.fn(
      () =>
        new Promise<SlpcApproveResult>((resolve) => {
          release = () => resolve({ items: [{ itemId: 1, approved: true, error: null, item: null }] });
        }),
    );
    const plan = createSlpcPlan(port, "group-1");
    await vi.waitFor(() => expect(plan.items()).toHaveLength(1));
    const first = plan.approve(plan.items());
    await plan.approve(plan.items());
    expect(port.approve).toHaveBeenCalledTimes(1);
    release();
    await first;
    plan.dispose();
  });

  it("R-SW-13 a change of the group reloads the plan, and a disposed plan ignores later answers", async () => {
    const all = [pending(1)];
    const { port, items } = fakePort(all);
    let listener: () => void = () => undefined;
    port.onChanged = vi.fn((next: () => void) => {
      listener = next;
      return () => undefined;
    });
    const plan = createSlpcPlan(port, "group-1");
    await vi.waitFor(() => expect(plan.items()).toHaveLength(1));
    const before = items.mock.calls.length;
    listener();
    await vi.waitFor(() => expect(items.mock.calls.length).toBeGreaterThan(before));
    plan.dispose();
    const after = items.mock.calls.length;
    listener();
    await settled();
    expect(items.mock.calls.length).toBe(after);
  });
});
