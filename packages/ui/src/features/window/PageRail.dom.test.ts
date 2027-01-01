import { render } from "@solidjs/testing-library";
import { describe, expect, it, vi } from "vitest";
import { PageRail, type PageRailPage, type PageRailPinnablePage, type PageRailProps } from "./PageRail";

function rail(current: PageRailPage | null, overrides: Partial<PageRailProps> = {}) {
  const props: PageRailProps = {
    hidden: false,
    current,
    pinned: ["openFactory", "dashboard", "schedule", "crm"],
    onPinChange: vi.fn(),
    usageRows: [],
    onAgents: vi.fn(),
    onUsage: vi.fn(),
    onSettings: vi.fn(),
    onSlpcBoard: vi.fn(),
    onDashboard: vi.fn(),
    onSchedule: vi.fn(),
    ...overrides,
  };
  return render(() => PageRail(props));
}

describe("R-SW-16 page rail groups", () => {
  it("R-SW-16 highlights the group entry while a grouped page is open", () => {
    const { container, unmount } = rail("schedule");
    const current = container.querySelectorAll('[aria-current="page"]');
    expect(Array.from(current).map((element) => element.getAttribute("aria-label"))).toEqual(["Schedule"]);
    unmount();
    const threads = rail("tasks");
    expect(
      Array.from(threads.container.querySelectorAll('[aria-current="page"]')).map((element) =>
        element.getAttribute("aria-label"),
      ),
    ).toEqual(["Harness"]);
    threads.unmount();
  });

  it("R-SW-16 has no Plugins, Threads, Library or Workflows entry of its own", () => {
    const { container } = rail(null);
    const labels = Array.from(container.querySelectorAll("button[aria-label]")).map((element) =>
      element.getAttribute("aria-label"),
    );
    expect(labels).toEqual(expect.arrayContaining(["Harness", "Dashboard", "Schedule", "Agents", "Settings"]));
    for (const label of ["Plugins & skills", "Threads", "Library", "Workflows"]) expect(labels).not.toContain(label);
  });

  it("R-SW-16 a removed pin does not show a page and Schedule stays in the More menu", () => {
    const pinned: PageRailPinnablePage[] = ["openFactory"];
    const { container } = rail(null, { pinned });
    const labels = Array.from(container.querySelectorAll("button[aria-label]")).map((element) =>
      element.getAttribute("aria-label"),
    );
    expect(labels).not.toContain("Schedule");
    expect(labels).toContain("More");
  });

  it("R-FH-23 shows one Agent factory entry and no Harness or Office entry where Agent factory opens", () => {
    const { container, unmount } = rail("openFactory", { onSlpcBoard: undefined, onOpenFactory: vi.fn() });
    const labels = Array.from(container.querySelectorAll("button[aria-label]")).map((element) =>
      element.getAttribute("aria-label"),
    );
    expect(labels).toContain("Agent factory");
    expect(labels).not.toContain("Harness");
    expect(labels).not.toContain("Office");
    expect(
      Array.from(container.querySelectorAll('[aria-current="page"]')).map((element) =>
        element.getAttribute("aria-label"),
      ),
    ).toEqual(["Agent factory"]);
    unmount();
  });

  it("R-FH-103 the width button reports aria-expanded and the rail shows labels when wide", () => {
    const onWideChange = vi.fn();
    const { container, unmount } = rail("agents", { wide: true, onWideChange });
    const toggle = container.querySelector('button[aria-expanded="true"]');
    expect(toggle?.getAttribute("aria-label")).toBe("Collapse");
    expect(container.querySelector("nav[data-wide]")).not.toBeNull();
    toggle?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(onWideChange).toHaveBeenCalledWith(false);
    unmount();
  });

  it("R-FH-100 the Skills item is a rail button that opens the skills page", () => {
    const onSkills = vi.fn();
    const { container, unmount } = rail("skills", { onSkills });
    const skills = container.querySelector('button[aria-label="Skills"]');
    expect(skills?.getAttribute("aria-current")).toBe("page");
    skills?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(onSkills).toHaveBeenCalledTimes(1);
    unmount();
  });
});
