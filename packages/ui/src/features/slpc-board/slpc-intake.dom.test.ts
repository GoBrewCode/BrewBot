import type { SlpcWorkItem } from "@brewbot/contracts/ipc";
import { fireEvent, render, screen, within } from "@solidjs/testing-library";
import { describe, expect, it, vi } from "vitest";
import { SlpcIntakeDialog } from "./SlpcIntakeDialog";
import type { SlpcParentChoice } from "./slpc-board-model";

// Solid 2 applies store writes on the next flush; wait one tick before the click reads the draft.
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

const EPIC: SlpcWorkItem = {
  id: 1,
  type: "Epic",
  title: "Epic demo",
  description: "",
  acceptanceCriteria: "",
  state: "Active",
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
};
const PARENTS: SlpcParentChoice[] = [{ id: EPIC.id, title: EPIC.title, type: EPIC.type }];

describe("R-SB-12 new request dialog", () => {
  it("R-SB-12 does not send an intake when the summary is empty", async () => {
    const onSubmit = vi.fn(async () => undefined);
    render(() => SlpcIntakeDialog({ parents: PARENTS, busy: false, onClose: vi.fn(), onSubmit }));

    await flush();
    const save = screen.getByRole("button", { name: "Create request" });
    expect(save).toHaveProperty("disabled", true);
    fireEvent.click(save);
    await flush();

    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("R-SB-12 offers Epic as a type and every item as an optional parent", () => {
    render(() => SlpcIntakeDialog({ parents: PARENTS, busy: false, onClose: vi.fn(), onSubmit: vi.fn() }));

    expect(within(screen.getByRole("combobox", { name: "Type" })).getByRole("option", { name: "Epic" })).toBeTruthy();
    const parent = screen.getByRole("combobox", { name: "Parent" });
    expect(within(parent).getByRole("option", { name: "No parent" })).toBeTruthy();
    expect(within(parent).getByRole("option", { name: "#1 Epic demo" })).toBeTruthy();
  });

  it("R-SB-12 sends an intake with the chosen type, lane and parent and createItem true", async () => {
    const onSubmit = vi.fn(async () => undefined);
    render(() => SlpcIntakeDialog({ parents: PARENTS, busy: false, onClose: vi.fn(), onSubmit }));

    fireEvent.input(screen.getByRole("textbox", { name: /Summary/ }), { target: { value: "  Demo request  " } });
    fireEvent.change(screen.getByRole("combobox", { name: "Type" }), { target: { value: "Bug" } });
    fireEvent.change(screen.getByRole("combobox", { name: "Lane" }), { target: { value: "high_risk" } });
    fireEvent.change(screen.getByRole("combobox", { name: "Parent" }), { target: { value: "1" } });
    await flush();
    fireEvent.click(screen.getByRole("button", { name: "Create request" }));
    await flush();

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith({
      kind: "intake",
      workType: "Bug",
      summary: "Demo request",
      lane: "high_risk",
      createItem: true,
      parentId: 1,
    });
  });
});
