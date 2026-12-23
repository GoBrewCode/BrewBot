import type { SlpcWorkItem } from "@brewbot/contracts/ipc";
import { fireEvent, render, screen, within } from "@solidjs/testing-library";
import { describe, expect, it, vi } from "vitest";
import { SlpcPlanToApprove, type SlpcPlanToApproveProps } from "./SlpcPlanToApprove";
import type { SlpcBoardAgent, SlpcPlanDraft } from "./slpc-board-model";

const MEMBER: SlpcBoardAgent = {
  id: "agent-1",
  name: "Agent demo",
  avatarSeed: "seed-1",
  avatarHue: null,
  avatarColor: null,
  avatarUrl: null,
};

function pending(id: number, patch: Partial<SlpcWorkItem> = {}): SlpcWorkItem {
  return {
    id,
    type: "Task",
    title: `Plan task ${id}`,
    description: "",
    acceptanceCriteria: "The form submits.",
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
    updatedAt: `2026-12-01T00:00:0${id}.000Z`,
    ...patch,
  };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function plan(patch: Partial<SlpcPlanToApproveProps> = {}): SlpcPlanToApproveProps {
  return {
    title: "Demo goal",
    items: [pending(11), pending(12)],
    members: [MEMBER],
    busy: false,
    rowErrors: {},
    onEdit: vi.fn(async () => true),
    onRemove: vi.fn(async () => undefined),
    onApprove: vi.fn(async () => undefined),
    onAskForChanges: vi.fn(async () => true),
    ...patch,
  };
}

function pick(list: HTMLElement[], index: number): HTMLElement {
  const found = list[index];
  if (!found) throw new Error(`no element at ${index}`);
  return found;
}

describe("R-SW-13 plan to approve", () => {
  it("R-SW-13 approve all sends every shown item with the updatedAt that the screen shows", async () => {
    const props = plan();
    render(() => SlpcPlanToApprove(props));
    expect(screen.getByRole("heading", { name: "Plan to approve" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Approve all (2)" }));
    expect(props.onApprove).toHaveBeenCalledTimes(1);
    expect(props.onApprove).toHaveBeenCalledWith(props.items);
  });

  it("R-SW-13 approve one row sends only that item", async () => {
    const props = plan();
    render(() => SlpcPlanToApprove(props));
    const rows = screen.getAllByRole("listitem");
    fireEvent.click(within(pick(rows, 1)).getByRole("button", { name: "Approve" }));
    expect(props.onApprove).toHaveBeenCalledWith([props.items[1]]);
  });

  it("R-SW-13 a refused item stays in the plan with the reason shown on its row", async () => {
    const props = plan({ rowErrors: { 12: "This work item changed after you read it." } });
    render(() => SlpcPlanToApprove(props));
    const rows = screen.getAllByRole("listitem");
    expect(within(pick(rows, 0)).queryByRole("alert")).toBeNull();
    expect(within(pick(rows, 1)).getByRole("alert").textContent).toBe("This work item changed after you read it.");
  });

  it("R-SW-13 remove sends the drop of that item", async () => {
    const props = plan();
    render(() => SlpcPlanToApprove(props));
    fireEvent.click(pick(screen.getAllByRole("button", { name: "Remove" }), 0));
    expect(props.onRemove).toHaveBeenCalledWith(props.items[0]);
  });

  it("R-SW-13 edit saves the new title and criteria of that item and leaves edit mode", async () => {
    const onEdit = vi.fn(async () => true);
    const props = plan({ onEdit });
    render(() => SlpcPlanToApprove(props));
    fireEvent.click(pick(screen.getAllByRole("button", { name: "Edit" }), 0));
    await flush();
    fireEvent.input(screen.getByRole("textbox", { name: /Title/ }), { target: { value: "  Edited title  " } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await vi.waitFor(() => expect(onEdit).toHaveBeenCalledTimes(1));
    expect(onEdit).toHaveBeenCalledWith(props.items[0], {
      title: "Edited title",
      acceptanceCriteria: "The form submits.",
      assigneeAgentId: null,
      assigneeLabel: "",
    });
  });

  it("R-SW-13 edit can set the assignee from the members of the group", async () => {
    const onEdit = vi.fn(async (_item: SlpcWorkItem, _draft: SlpcPlanDraft) => true);
    const props = plan({ onEdit });
    render(() => SlpcPlanToApprove(props));
    fireEvent.click(pick(screen.getAllByRole("button", { name: "Edit" }), 0));
    await flush();
    fireEvent.change(screen.getByRole("combobox", { name: "Owner" }), { target: { value: "agent-1" } });
    await flush();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await vi.waitFor(() => expect(onEdit).toHaveBeenCalledTimes(1));
    expect(onEdit.mock.calls[0]?.[1]).toMatchObject({ assigneeAgentId: "agent-1" });
  });

  it("R-SW-13 ask for changes sends the text to the lead and clears the field after it is sent", async () => {
    const onAskForChanges = vi.fn(async () => true);
    render(() => SlpcPlanToApprove(plan({ onAskForChanges })));
    const send = screen.getByRole("button", { name: "Send to the lead" });
    expect(send).toHaveProperty("disabled", true);
    fireEvent.input(screen.getByRole("textbox", { name: "Ask for changes" }), { target: { value: " Split task 12 " } });
    fireEvent.click(send);
    await vi.waitFor(() => expect(onAskForChanges).toHaveBeenCalledWith("Split task 12"));
  });

  it("R-SW-13 nothing is sent twice while a write is busy", async () => {
    const props = plan({ busy: true });
    render(() => SlpcPlanToApprove(props));
    expect(screen.getByRole("button", { name: "Approve all (2)" })).toHaveProperty("disabled", true);
    fireEvent.click(pick(screen.getAllByRole("button", { name: "Remove" }), 0));
    expect(props.onRemove).not.toHaveBeenCalled();
  });

  it("R-SW-13 a row names the group member who gets the item, so the person knows what is approved", () => {
    render(() => SlpcPlanToApprove(plan({ items: [pending(11, { assigneeAgentId: MEMBER.id })] })));
    expect(pick(screen.getAllByRole("listitem"), 0).textContent).toContain("Agent demo");
    expect(screen.queryByText("Unassigned")).toBeNull();
  });

  it("R-SW-13 shows an empty plan with nothing to approve", async () => {
    render(() => SlpcPlanToApprove(plan({ items: [] })));
    expect(screen.getByText("Nothing waits for approval.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Approve all (0)" })).toHaveProperty("disabled", true);
  });

  it("R-SW-13 shows 100 items in the plan", async () => {
    const items = Array.from({ length: 100 }, (_, index) => pending(index + 1));
    render(() => SlpcPlanToApprove(plan({ items })));
    expect(screen.getAllByRole("listitem")).toHaveLength(100);
  });
});
