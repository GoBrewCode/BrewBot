import {
  PAGE_RAIL_HIDDEN_BY_DEFAULT,
  PAGE_RAIL_HIDEABLE_ITEMS,
  PAGE_RAIL_PINNABLE_PAGES,
} from "@brewbot/ui/features/window/PageRail";
import { describe, expect, it } from "vitest";
import { railHiddenItems, railPinFlags, railPinnedPages, railPinsAfterChange } from "./rail-pins";

const PAGES = PAGE_RAIL_PINNABLE_PAGES;

describe("R-FH-23 one Agent factory slot on the rail", () => {
  it("R-FH-23 pins Agent factory, Dashboard and Schedule by default, with no Harness entry", () => {
    expect(railPinnedPages(PAGES, {})).toEqual(["openFactory", "dashboard", "schedule"]);
    expect(PAGES).toEqual(["openFactory", "office", "dashboard", "schedule", "workflows", "crm"]);
  });

  it("R-FH-23 a person who pinned Harness with the earlier default gets Agent factory in the same place", () => {
    expect(railPinnedPages(PAGES, { dashboard: true, slpcBoard: true, schedule: false })).toEqual([
      "openFactory",
      "dashboard",
      "crm",
    ]);
  });

  it("R-FH-23 a person who pinned Office only gets Agent factory, and keeps Office for a server without the factory", () => {
    expect(railPinnedPages(PAGES, { office: true, slpcBoard: false })).toEqual([
      "openFactory",
      "office",
      "dashboard",
      "crm",
    ]);
    expect(railPinnedPages(PAGES, { office: true, slpcBoard: false, schedule: false })).toEqual([
      "openFactory",
      "office",
      "dashboard",
      "crm",
    ]);
  });

  it("R-FH-23 a person who unpinned both Harness and Office loses the Agent factory pin", () => {
    expect(railPinnedPages(PAGES, { slpcBoard: false, office: false, dashboard: true })).toEqual(["dashboard", "crm"]);
  });

  it("R-FH-23 a person who unpinned only one of Harness and Office keeps Agent factory pinned", () => {
    expect(railPinnedPages(PAGES, { slpcBoard: false, office: undefined, dashboard: true })).toEqual([
      "openFactory",
      "dashboard",
      "crm",
    ]);
    expect(railPinnedPages(PAGES, { slpcBoard: undefined, office: false, dashboard: true })).toEqual([
      "openFactory",
      "dashboard",
      "crm",
    ]);
  });

  it("R-FH-23 a person who unpinned Agent factory keeps it unpinned, even if Harness was pinned", () => {
    expect(railPinnedPages(PAGES, { openFactory: false, slpcBoard: true, dashboard: true })).toEqual([
      "dashboard",
      "crm",
    ]);
  });

  it("R-FH-23 a saved pin for a removed page is ignored and crashes nothing", () => {
    const removed = { plugins: true, tasks: true, library: true };
    expect(Object.keys(railPinFlags(PAGES, removed))).toEqual([...PAGES]);
    expect(railPinnedPages(PAGES, removed)).toEqual(["openFactory", "dashboard", "crm"]);
  });

  it("R-FH-23 a person who pinned only Workflows still has Schedule in More", () => {
    const flags = railPinFlags(PAGES, { workflows: true });
    expect(flags.schedule).toBe(false);
    expect(PAGES).toContain("schedule");
  });

  it("R-FH-23 a person's own pin change keeps the whole rail, so a later default change moves nothing", () => {
    const saved = railPinsAfterChange(PAGES, {}, "crm", true);
    expect(Object.keys(saved).sort()).toEqual([...PAGES].sort());
    expect(railPinnedPages(PAGES, saved)).toEqual(["openFactory", "dashboard", "schedule", "crm"]);
    expect(railPinnedPages(PAGES, railPinsAfterChange(PAGES, saved, "schedule", false))).toEqual([
      "openFactory",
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
      "openFactory",
      "dashboard",
      "crm",
    ]);
  });
});
