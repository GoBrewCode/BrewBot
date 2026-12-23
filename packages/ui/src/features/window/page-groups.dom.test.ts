import { describe, expect, it } from "vitest";
import { pageGroupOf, pageGroupTabsFor, railEntryOf } from "./page-groups";

describe("R-SW-16 page groups", () => {
  it("R-SW-16 Threads and Library and Workflows belong to the Harness, Dashboard and Schedule groups", () => {
    expect(pageGroupOf("tasks")).toEqual(["slpcBoard", "tasks"]);
    expect(pageGroupOf("library")).toEqual(["dashboard", "library"]);
    expect(pageGroupOf("workflows")).toEqual(["schedule", "workflows"]);
    expect(pageGroupOf("usage")).toEqual([]);
  });

  it("R-SW-16 a grouped page highlights its group entry in the rail, other pages keep their own entry", () => {
    expect(railEntryOf("tasks")).toBe("slpcBoard");
    expect(railEntryOf("slpcBoard")).toBe("slpcBoard");
    expect(railEntryOf("library")).toBe("dashboard");
    expect(railEntryOf("workflows")).toBe("schedule");
    expect(railEntryOf("crm")).toBe("crm");
    expect(railEntryOf(null)).toBeNull();
  });

  it("R-SW-16 shows tabs only for the available pages, and no bar when one page is left", () => {
    const all = () => true;
    expect(pageGroupTabsFor("tasks", all)).toEqual(["slpcBoard", "tasks"]);
    expect(pageGroupTabsFor("workflows", (page) => page !== "workflows")).toEqual([]);
    expect(pageGroupTabsFor("library", (page) => page === "library")).toEqual([]);
    expect(pageGroupTabsFor("dashboard", (page) => page === "dashboard")).toEqual([]);
    expect(pageGroupTabsFor("usage", all)).toEqual([]);
  });
});
