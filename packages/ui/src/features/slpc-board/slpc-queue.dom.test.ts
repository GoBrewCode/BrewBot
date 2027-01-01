import { cleanup, render, screen, within } from "@solidjs/testing-library";
import { afterEach, describe, expect, it } from "vitest";
import { SlpcQueuePanel } from "./SlpcQueuePanel";

afterEach(cleanup);

describe("R-MLT-03 the queue of a factory", () => {
  it("R-MLT-03 lists the waiting items in order, each with the reason it waits", () => {
    render(() =>
      SlpcQueuePanel({
        running: 2,
        limit: 2,
        rows: [
          { itemId: 9, title: "Second", position: 2, reason: "runningLimit" },
          { itemId: 7, title: "First", position: 1, reason: "runningLimit" },
        ],
      }),
    );
    const panel = screen.getByRole("region", { name: "Waiting in line (2)" });
    expect(within(panel).getByRole("heading", { level: 3, name: "Waiting in line (2)" })).toBeTruthy();
    expect(within(panel).getByText("2 of 2 bots are running")).toBeTruthy();
    const rows = within(panel).getAllByRole("listitem");
    expect(rows).toHaveLength(2);
    expect(rows[0]?.textContent).toContain("#7 First");
    expect(rows[0]?.textContent).toContain("Waiting: the factory is at its limit (2 of 2 running)");
    expect(rows[1]?.textContent).toContain("#9 Second");
  });

  it("R-MLT-03 says when the factory has no limit", () => {
    render(() =>
      SlpcQueuePanel({
        running: 1,
        limit: null,
        rows: [{ itemId: 3, title: "Waiting", position: 1, reason: "runningLimit" }],
      }),
    );
    expect(screen.getByText("No running limit for this factory")).toBeTruthy();
  });

  it("R-MLT-03 shows nothing when no item waits", () => {
    render(() => SlpcQueuePanel({ running: 1, limit: 2, rows: [] }));
    expect(screen.queryByRole("region", { name: /Waiting in line/ })).toBeNull();
  });
});
