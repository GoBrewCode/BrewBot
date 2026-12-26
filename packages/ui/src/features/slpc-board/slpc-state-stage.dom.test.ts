import type { SlpcState } from "@brewbot/contracts/ipc";
import { fireEvent, render, screen, within } from "@solidjs/testing-library";
import { describe, expect, it, vi } from "vitest";
import { SlpcStateCounts } from "./SlpcStateCounts";
import { EMPTY_SLPC_FILTER, type SlpcBoardFilter } from "./slpc-board-model";

const COUNTS: Record<SlpcState, number> = {
  New: 2,
  Accepted: 0,
  Active: 1,
  Resolved: 0,
  Closed: 0,
  Blocked: 0,
  Removed: 0,
};

function renderCounts(options: { open: boolean; filter?: SlpcBoardFilter; onFilterChange?: () => void }) {
  return render(() =>
    SlpcStateCounts({
      stateCounts: COUNTS,
      pendingApproval: 0,
      filter: options.filter ?? EMPTY_SLPC_FILTER,
      onFilterChange: options.onFilterChange ?? (() => undefined),
      stage: { open: options.open, onOpenChange: () => undefined, items: [], agents: [] },
    }),
  );
}

describe("Harness state stage", () => {
  it("filters by a podium and clears the filter when the same podium is pressed again", async () => {
    const onFilterChange = vi.fn();
    const { unmount } = renderCounts({ open: true, onFilterChange });
    fireEvent.click(await screen.findByRole("button", { name: "Active 1" }));
    expect(onFilterChange).toHaveBeenLastCalledWith({ ...EMPTY_SLPC_FILTER, state: "Active" });
    unmount();

    const selected = { ...EMPTY_SLPC_FILTER, state: "Active" as const };
    renderCounts({ open: true, filter: selected, onFilterChange });
    const pressed = await screen.findByRole("button", { name: "Active 1" });
    expect(pressed.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(pressed);
    expect(onFilterChange).toHaveBeenLastCalledWith({ ...EMPTY_SLPC_FILTER, state: null });
  });

  it("shows the state chips in one row when the stage is collapsed", async () => {
    renderCounts({ open: false });
    const row = within(await screen.findByRole("navigation", { name: "Items by state" }));
    expect(row.getByRole("button", { name: /^All/ })).toBeTruthy();
    expect(row.getByRole("button", { name: /Active/ })).toBeTruthy();
  });
});
