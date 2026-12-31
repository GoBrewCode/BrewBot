import {
  PAGE_RAIL_HIDDEN_BY_DEFAULT,
  PAGE_RAIL_HIDEABLE_ITEMS,
  PAGE_RAIL_PINNABLE_PAGES,
} from "@brewbot/ui/features/window/PageRail";
import { describe, expect, it } from "vitest";
import { railHiddenItems, railPinFlags, railPinnedPages, railPinsAfterChange } from "./rail-pins";

const PAGES = PAGE_RAIL_PINNABLE_PAGES;

describe("R-SW-16 rail pins by page groups", () => {
  it("R-SW-16 pins Harness, Office, Dashboard and Schedule by default, and Workflows and CRM stay in More", () => {
    expect(railPinnedPages(PAGES, {})).toEqual(["slpcBoard", "office", "dashboard", "schedule"]);
    expect(PAGES).toEqual(["slpcBoard", "office", "dashboard", "schedule", "openFactory", "workflows", "crm"]);
  });

  it("R-SW-16 a person who already pinned pages with the earlier default keeps those pins", () => {
    expect(railPinnedPages(PAGES, { dashboard: true, slpcBoard: true, schedule: false })).toEqual([
      "slpcBoard",
      "office",
      "dashboard",
      "crm",
    ]);
  });

  it("R-SW-16 a saved pin for a removed page is ignored and crashes nothing", () => {
    const removed = { plugins: true, tasks: true, library: true };
    expect(Object.keys(railPinFlags(PAGES, removed))).toEqual([...PAGES]);
    expect(railPinnedPages(PAGES, removed)).toEqual(["slpcBoard", "office", "dashboard", "crm"]);
  });

  it("R-SW-16 a person who pinned only Workflows still has Schedule in More", () => {
    const flags = railPinFlags(PAGES, { workflows: true });
    expect(flags.schedule).toBe(false);
    expect(PAGES).toContain("schedule");
  });

  it("R-SW-16 a person's own pin change keeps the whole rail, so a later default change moves nothing", () => {
    const saved = railPinsAfterChange(PAGES, {}, "crm", true);
    expect(Object.keys(saved).sort()).toEqual([...PAGES].sort());
    expect(railPinnedPages(PAGES, saved)).toEqual(["slpcBoard", "office", "dashboard", "schedule", "crm"]);
    expect(railPinnedPages(PAGES, railPinsAfterChange(PAGES, saved, "schedule", false))).toEqual([
      "slpcBoard",
      "office",
      "dashboard",
      "crm",
    ]);
  });
});

describe("saved rail choices for the removed BrewBot credits page", () => {
  it("a saved hide or pin for the removed credits item is ignored and crashes nothing", () => {
    const saved = { credits: true, marketplace: false };
    expect(railHiddenItems(PAGE_RAIL_HIDEABLE_ITEMS, saved, PAGE_RAIL_HIDDEN_BY_DEFAULT)).toEqual(["serverResources"]);
    expect(railPinnedPages(PAGE_RAIL_PINNABLE_PAGES, { ...saved, dashboard: true })).toEqual([
      "slpcBoard",
      "office",
      "dashboard",
      "crm",
    ]);
  });
});
