import { PAGE_RAIL_PINNABLE_PAGES } from "@brewbot/ui/features/window/PageRail";
import { describe, expect, it } from "vitest";
import { railPinFlags, railPinnedPages, railPinsAfterChange } from "./rail-pins";

const PAGES = PAGE_RAIL_PINNABLE_PAGES;

describe("R-SW-16 rail pins by plugin flow", () => {
  it("R-SW-16 pins Harness, Plugins and skills, Dashboard and Schedule by default, after Agents", () => {
    expect(railPinnedPages(PAGES, {})).toEqual(["slpcBoard", "plugins", "dashboard", "schedule"]);
    expect(PAGES.slice(0, 4)).toEqual(["slpcBoard", "plugins", "dashboard", "schedule"]);
  });

  it("R-SW-16 keeps Workflows, Threads, Library and CRM in More, and removes no page", () => {
    const flags = railPinFlags(PAGES, {});
    for (const page of ["workflows", "tasks", "library", "crm"] as const) expect(flags[page]).toBe(false);
    expect(PAGES).toEqual(expect.arrayContaining(["workflows", "tasks", "library", "crm", "dashboard", "schedule"]));
    expect(PAGES).toHaveLength(8);
  });

  it("R-SW-16 a person who already pinned pages with the earlier default keeps those pins, and gets Plugins and skills pinned", () => {
    const earlier = { dashboard: true, slpcBoard: true, library: false };
    expect(railPinnedPages(PAGES, earlier)).toEqual(["slpcBoard", "plugins", "dashboard", "workflows", "tasks", "crm"]);
    expect(railPinnedPages(PAGES, { workflows: true })).toEqual([
      "slpcBoard",
      "plugins",
      "dashboard",
      "workflows",
      "tasks",
      "library",
      "crm",
    ]);
  });

  it("R-SW-16 a person's own pin change keeps the whole rail, so a later default change moves nothing", () => {
    const saved = railPinsAfterChange(PAGES, {}, "crm", true);
    expect(Object.keys(saved).sort()).toEqual([...PAGES].sort());
    expect(railPinnedPages(PAGES, saved)).toEqual(["slpcBoard", "plugins", "dashboard", "schedule", "crm"]);
    expect(railPinnedPages(PAGES, railPinsAfterChange(PAGES, saved, "schedule", false))).toEqual([
      "slpcBoard",
      "plugins",
      "dashboard",
      "crm",
    ]);
  });

  it("R-SW-16 Plugins and skills and Harness can be unpinned and pinned again by a person", () => {
    const unpinned = railPinsAfterChange(PAGES, {}, "plugins", false);
    expect(railPinnedPages(PAGES, unpinned)).not.toContain("plugins");
    expect(railPinnedPages(PAGES, railPinsAfterChange(PAGES, unpinned, "plugins", true))).toContain("plugins");
  });
});
