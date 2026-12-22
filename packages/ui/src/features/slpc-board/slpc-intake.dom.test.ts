import type { SlpcRoom, SlpcWorkItem } from "@brewbot/contracts/ipc";
import { fireEvent, render, screen } from "@solidjs/testing-library";
import { describe, expect, it, vi } from "vitest";
import { SlpcIntakeDialog } from "./SlpcIntakeDialog";
import { SlpcRoomDialog } from "./SlpcRoomDialog";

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
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-01T00:00:00.000Z",
};
const ROOMS: SlpcRoom[] = [{ item: EPIC, total: 0, closed: 0 }];

describe("R-SB-12 new request dialog", () => {
  it("R-SB-12 does not send an intake when the summary is empty", async () => {
    const onSubmit = vi.fn(async () => undefined);
    render(() => SlpcIntakeDialog({ rooms: ROOMS, busy: false, onClose: vi.fn(), onSubmit }));

    await flush();
    const save = screen.getByRole("button", { name: "Create request" });
    expect(save).toHaveProperty("disabled", true);
    fireEvent.click(save);
    await flush();

    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("R-SB-12 sends an intake with the chosen type, lane and room and createItem true", async () => {
    const onSubmit = vi.fn(async () => undefined);
    render(() => SlpcIntakeDialog({ rooms: ROOMS, busy: false, onClose: vi.fn(), onSubmit }));

    fireEvent.input(screen.getByRole("textbox", { name: /Summary/ }), { target: { value: "  Demo request  " } });
    fireEvent.change(screen.getByRole("combobox", { name: "Type" }), { target: { value: "Bug" } });
    fireEvent.change(screen.getByRole("combobox", { name: "Lane" }), { target: { value: "high_risk" } });
    fireEvent.change(screen.getByRole("combobox", { name: "Room" }), { target: { value: "1" } });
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

describe("R-SB-12 new room dialog", () => {
  it("R-SB-12 creates an Epic with the title and description", async () => {
    const onSubmit = vi.fn(async () => undefined);
    render(() => SlpcRoomDialog({ busy: false, onClose: vi.fn(), onSubmit }));

    fireEvent.input(screen.getByRole("textbox", { name: /Title/ }), { target: { value: "Room demo" } });
    fireEvent.input(screen.getByRole("textbox", { name: /Description/ }), {
      target: { value: "Room description demo" },
    });
    await flush();
    fireEvent.click(screen.getByRole("button", { name: "Create room" }));
    await flush();

    expect(onSubmit).toHaveBeenCalledWith({
      kind: "create",
      type: "Epic",
      title: "Room demo",
      description: "Room description demo",
    });
  });
});
