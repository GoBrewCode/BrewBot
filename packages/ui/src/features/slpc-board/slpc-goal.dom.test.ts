import { fireEvent, render, screen } from "@solidjs/testing-library";
import { describe, expect, it, vi } from "vitest";
import { SlpcGroupBar } from "./SlpcGroupBar";
import { SlpcNewGoalDialog } from "./SlpcNewGoalDialog";

const GROUPS = [
  { id: "group-1", name: "Demo group" },
  { id: "group-2", name: "Second group" },
];

describe("R-SW-12 new goal dialog", () => {
  it("R-SW-12 sends the goal with the first group, the trimmed title and no empty details", async () => {
    const onSubmit = vi.fn(async () => undefined);
    render(() => SlpcNewGoalDialog({ groups: GROUPS, busy: false, onClose: vi.fn(), onSubmit }));
    const save = screen.getByRole("button", { name: "Create goal" });
    expect(save).toHaveProperty("disabled", true);
    fireEvent.input(screen.getByRole("textbox", { name: /Goal/ }), { target: { value: "  Ship the login  " } });
    await vi.waitFor(() => expect(save).toHaveProperty("disabled", false));
    fireEvent.click(save);
    await vi.waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit).toHaveBeenCalledWith({ channelId: "group-1", title: "Ship the login" });
  });

  it("R-SW-12 sends the details when they are written, and the chosen group", async () => {
    const onSubmit = vi.fn(async () => undefined);
    render(() => SlpcNewGoalDialog({ groups: GROUPS, busy: false, onClose: vi.fn(), onSubmit }));
    fireEvent.change(screen.getByRole("combobox", { name: /Channel/ }), { target: { value: "group-2" } });
    fireEvent.input(screen.getByRole("textbox", { name: /Goal/ }), { target: { value: "Goal demo" } });
    fireEvent.input(screen.getByRole("textbox", { name: "Details" }), { target: { value: " More words " } });
    await vi.waitFor(() =>
      expect(screen.getByRole("button", { name: "Create goal" })).toHaveProperty("disabled", false),
    );
    fireEvent.click(screen.getByRole("button", { name: "Create goal" }));
    await vi.waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit).toHaveBeenCalledWith({ channelId: "group-2", title: "Goal demo", description: "More words" });
  });

  it("R-SW-12 a fixed group is shown as text and not as a choice", async () => {
    render(() =>
      SlpcNewGoalDialog({ groups: GROUPS, channelId: "group-2", busy: false, onClose: vi.fn(), onSubmit: vi.fn() }),
    );
    expect(screen.queryByRole("combobox", { name: /Channel/ })).toBeNull();
    expect(screen.getByText("Second group")).toBeTruthy();
  });

  it("R-SW-12 a title over 200 characters is not sent", async () => {
    const onSubmit = vi.fn(async () => undefined);
    render(() => SlpcNewGoalDialog({ groups: GROUPS, busy: false, onClose: vi.fn(), onSubmit }));
    fireEvent.input(screen.getByRole("textbox", { name: /Goal/ }), { target: { value: "x".repeat(201) } });
    await vi.waitFor(() =>
      expect(screen.getByRole("button", { name: "Create goal" })).toHaveProperty("disabled", true),
    );
    expect(onSubmit).not.toHaveBeenCalled();
  });
});

describe("R-SW-12 group bar", () => {
  it("R-SW-12 opens the new goal dialog and the plan, and shows the status line", async () => {
    const onNewGoal = vi.fn();
    const onOpenPlan = vi.fn();
    render(() =>
      SlpcGroupBar({ pendingApproval: 3, status: "The lead is splitting the goal.", onNewGoal, onOpenPlan }),
    );
    fireEvent.click(screen.getByRole("button", { name: "New goal" }));
    fireEvent.click(screen.getByRole("button", { name: "Plan to approve (3)" }));
    expect(onNewGoal).toHaveBeenCalledTimes(1);
    expect(onOpenPlan).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("status").textContent).toBe("The lead is splitting the goal.");
  });
});
