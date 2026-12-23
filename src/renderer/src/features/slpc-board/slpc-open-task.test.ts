import { describe, expect, it, vi } from "vitest";
import { openGroupTask, type SlpcTaskPage } from "./slpc-open-task";

function page(patch: Partial<SlpcTaskPage>): SlpcTaskPage {
  return { channel: { id: "group-1" }, tasks: [], messages: [], olderCursor: null, ...patch };
}

const TASK = { id: "root-1", requestMessageId: "message-1" };

function navigation(pages: SlpcTaskPage[]) {
  let index = 0;
  return {
    showAgents: vi.fn(),
    open: vi.fn(async () => undefined),
    page: () => pages[index] ?? null,
    loadOlder: vi.fn(async () => {
      if (index < pages.length - 1) index += 1;
    }),
    focusMessage: vi.fn(),
  };
}

describe("R-SW-11 open the task of an item", () => {
  it("R-SW-11 opens the group and focuses the message that asked for the task", async () => {
    const nav = navigation([page({ tasks: [TASK], messages: [{ id: "message-1" }] })]);
    await openGroupTask(nav, "group-1", "root-1");
    expect(nav.showAgents).toHaveBeenCalled();
    expect(nav.open).toHaveBeenCalledWith("group-1");
    expect(nav.focusMessage).toHaveBeenCalledWith("group-1", "message-1");
  });

  it("R-SW-11 loads older messages until it finds the task", async () => {
    const nav = navigation([page({ olderCursor: 40 }), page({ tasks: [TASK], messages: [{ id: "message-1" }] })]);
    await openGroupTask(nav, "group-1", "root-1");
    expect(nav.loadOlder).toHaveBeenCalledTimes(1);
    expect(nav.focusMessage).toHaveBeenCalledWith("group-1", "message-1");
  });

  it("R-SW-11 stops when older messages cannot load or another group is open", async () => {
    const stuck = navigation([page({ olderCursor: 40 })]);
    await openGroupTask(stuck, "group-1", "root-1");
    expect(stuck.loadOlder).toHaveBeenCalledTimes(1);
    expect(stuck.focusMessage).not.toHaveBeenCalled();
    const other = navigation([page({ channel: { id: "group-2" }, tasks: [TASK], messages: [{ id: "message-1" }] })]);
    await openGroupTask(other, "group-1", "root-1");
    expect(other.focusMessage).not.toHaveBeenCalled();
  });
});
