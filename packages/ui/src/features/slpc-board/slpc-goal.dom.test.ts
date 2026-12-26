import { fireEvent, render, screen } from "@solidjs/testing-library";
import { describe, expect, it, vi } from "vitest";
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

  it("R-ORG-08 sends a goal of the whole company to the Chief of staff, not to a channel", async () => {
    const onSubmit = vi.fn(async () => undefined);
    const onSubmitCompany = vi.fn(async () => undefined);
    render(() =>
      SlpcNewGoalDialog({
        groups: GROUPS,
        busy: false,
        onClose: vi.fn(),
        onSubmit,
        chiefName: "Office bot",
        onSubmitCompany,
      }),
    );
    expect(screen.getByRole("option", { name: "Whole company: Office bot chooses" })).toHaveProperty("selected", true);
    fireEvent.input(screen.getByRole("textbox", { name: /Goal/ }), { target: { value: "Grow sales" } });
    const send = screen.getByRole("button", { name: "Send goal" });
    await vi.waitFor(() => expect(send).toHaveProperty("disabled", false));
    fireEvent.click(send);
    await vi.waitFor(() => expect(onSubmitCompany).toHaveBeenCalledWith({ title: "Grow sales", description: "" }));
    expect(onSubmit).not.toHaveBeenCalled();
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
