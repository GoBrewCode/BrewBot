import { cleanup, fireEvent, render, screen } from "@solidjs/testing-library";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SlpcDeleteDialog, type SlpcDeleteDialogProps } from "./SlpcDeleteDialog";

afterEach(() => cleanup());

function props(patch: Partial<SlpcDeleteDialogProps> = {}): SlpcDeleteDialogProps {
  return {
    item: { id: 7, title: "Login flow" },
    subItems: 2,
    busy: false,
    onCancel: vi.fn(),
    onConfirm: vi.fn(),
    ...patch,
  };
}

describe("SlpcDeleteDialog", () => {
  it("names the item, counts its sub-items and says it cannot be undone", () => {
    render(() => SlpcDeleteDialog(props()));

    expect(screen.getByText("Delete #7 Login flow?")).toBeTruthy();
    expect(screen.getByText("2 sub-items go with it.")).toBeTruthy();
    expect(screen.getByText("This cannot be undone. Files that the bots made are kept.")).toBeTruthy();
  });

  it("says it is counting while the sub-items are unknown, and none when there are none", () => {
    const { unmount } = render(() => SlpcDeleteDialog(props({ subItems: null })));
    expect(screen.getByText("Counting the sub-items…")).toBeTruthy();
    unmount();

    render(() => SlpcDeleteDialog(props({ subItems: 0 })));
    expect(screen.getByText("It has no sub-items.")).toBeTruthy();
  });

  it("confirms with Delete and cancels with Cancel", () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(() => SlpcDeleteDialog(props({ onConfirm, onCancel })));

    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
