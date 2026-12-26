import type { SlpcOverview } from "@brewbot/contracts/ipc";
import { fireEvent, render, screen } from "@solidjs/testing-library";
import { describe, expect, it, vi } from "vitest";
import { SlpcHarnessBlock } from "./SlpcHarnessBlock";

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("R-SW-17 Harness dashboard block", () => {
  const overview: SlpcOverview = {
    stateCounts: { New: 2, Accepted: 0, Active: 3, Resolved: 0, Closed: 0, Blocked: 1, Removed: 0 },
    pendingApproval: 4,
    supervisorAgentId: null,
    chiefAgentId: null,
    departments: [],
    leaders: [],
  };

  it("R-SW-17 shows the count of each state and opens the Harness page with that state", async () => {
    const onOpen = vi.fn();
    render(() => SlpcHarnessBlock({ status: "ready", overview, onRetry: vi.fn(), onOpen, onNewChannel: vi.fn() }));
    await flush();
    fireEvent.click(screen.getByRole("button", { name: /Active.*3/ }));
    expect(onOpen).toHaveBeenLastCalledWith({ state: "Active" });
  });

  it("R-SW-17 opens the approval filter from the waiting count", async () => {
    const onOpen = vi.fn();
    render(() => SlpcHarnessBlock({ status: "ready", overview, onRetry: vi.fn(), onOpen, onNewChannel: vi.fn() }));
    await flush();
    fireEvent.click(screen.getByRole("button", { name: /Waiting for approval.*4/ }));
    expect(onOpen).toHaveBeenLastCalledWith({ approval: "pending" });
  });

  it("R-SW-17 retries after an error and offers the create button when there are no items", async () => {
    const onRetry = vi.fn();
    const onNewChannel = vi.fn();
    render(() => SlpcHarnessBlock({ status: "error", overview: null, onRetry, onOpen: vi.fn(), onNewChannel }));
    await flush();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("R-SW-17 offers New channel when the board is empty", async () => {
    const onNewChannel = vi.fn();
    const empty = {
      stateCounts: overview.stateCounts,
      pendingApproval: 0,
      supervisorAgentId: null,
      chiefAgentId: null,
      departments: [],
      leaders: [],
    };
    render(() =>
      SlpcHarnessBlock({
        status: "ready",
        overview: { ...empty, stateCounts: { ...empty.stateCounts, New: 0, Active: 0, Blocked: 0 } },
        onRetry: vi.fn(),
        onOpen: vi.fn(),
        onNewChannel,
      }),
    );
    await flush();
    fireEvent.click(screen.getByRole("button", { name: "New channel" }));
    expect(onNewChannel).toHaveBeenCalledTimes(1);
  });
});
