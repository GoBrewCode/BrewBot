import type { SlpcOverview } from "@brewbot/contracts/ipc";
import { render } from "@solidjs/testing-library";
import { createComponent } from "@solidjs/web";
import { describe, expect, it, vi } from "vitest";
import { createHarnessOverview } from "./harness-overview";

const OVERVIEW: SlpcOverview = {
  stateCounts: { New: 1, Accepted: 0, Active: 2, Resolved: 0, Closed: 0, Blocked: 0, Removed: 0 },
  pendingApproval: 1,
  supervisorAgentId: null,
  chiefAgentId: null,
  departments: [],
  leaders: [],
};

describe("R-SW-19 the Harness block of the Dashboard", () => {
  it("R-SW-19 loads from a component body without stopping the page, and Retry loads again after an error", async () => {
    let fail = true;
    const host = {
      overview: vi.fn(async () => {
        if (fail) throw new Error("no data");
        return OVERVIEW;
      }),
      onChanged: () => () => undefined,
    };
    const created: ReturnType<typeof createHarnessOverview>[] = [];
    function Block() {
      created.push(createHarnessOverview(host));
      return null;
    }
    render(() => createComponent(Block, {}));
    const [block] = created;
    if (!block) throw new Error("The block did not mount.");
    await vi.waitFor(() => expect(block.status()).toBe("error"));
    fail = false;
    block.retry();
    await vi.waitFor(() => expect(block.status()).toBe("ready"));
    expect(block.overview()).toEqual(OVERVIEW);
    block.dispose();
  });
});
