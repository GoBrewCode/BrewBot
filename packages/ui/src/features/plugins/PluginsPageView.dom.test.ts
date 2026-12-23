import type { PluginSummary } from "@brewbot/contracts/ipc";
import { cleanup, fireEvent, render, screen } from "@solidjs/testing-library";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PluginsPageView, type PluginsPageViewProps } from "./PluginsPageView";

afterEach(cleanup);

const MANY: PluginSummary[] = Array.from({ length: 100 }, (_, index) => ({
  id: `plugin-${index + 1}`,
  name: `Demo pack ${index + 1}`,
  version: "1.0.0",
  description: "Demo skills.",
  revision: 1,
  builtIn: false,
  sourcePath: `/d/${index + 1}`,
  githubUrl: null,
  skills: [],
  updatedAt: "2026-12-20T09:00:00.000Z",
}));

function open(overrides: Partial<PluginsPageViewProps> = {}) {
  const props: PluginsPageViewProps = {
    plugins: MANY,
    status: "ready",
    error: null,
    adding: false,
    selectedId: null,
    onSelect: vi.fn(),
    onAdd: vi.fn(),
    onRetry: vi.fn(),
    ...overrides,
  };
  render(() => PluginsPageView(props));
  return props;
}

describe("R-SW-06 Plugins & skills page", () => {
  it("R-SW-06 the loading state is announced", () => {
    open({ plugins: [], status: "loading" });
    expect(screen.getByRole("status").textContent).toBe("Loading plugins...");
  });

  it("R-SW-06 an error shows Retry, which calls onRetry", () => {
    const props = open({ plugins: [], status: "error", error: "Plugins could not be loaded." });
    expect(screen.getByRole("alert").textContent).toContain("Plugins could not be loaded.");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(props.onRetry).toHaveBeenCalledTimes(1);
  });

  it("R-SW-06 the empty state offers one Add from folder button", () => {
    const props = open({ plugins: [] });
    expect(screen.getByText("No plugins yet")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Add from folder" })).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Add from folder" }));
    expect(props.onAdd).toHaveBeenCalledTimes(1);
  });

  it("R-SW-06 the count of skills uses the singular for one skill and the plural otherwise", () => {
    const plugin = (name: string, skillCount: number): PluginSummary => ({
      id: name,
      name,
      version: "1.0.0",
      description: "Demo skills.",
      revision: 1,
      builtIn: false,
      sourcePath: `/d/${name}`,
      githubUrl: null,
      skills: Array.from({ length: skillCount }, (_, index) => ({
        slug: `s${index}`,
        name: `s${index}`,
        description: "",
      })),
      updatedAt: "2026-12-20T09:00:00.000Z",
    });
    open({ plugins: [plugin("Demo one", 1), plugin("Demo two", 2)] });
    expect(screen.getByText(/1 skill$/)).toBeTruthy();
    expect(screen.getByText(/2 skills$/)).toBeTruthy();
  });

  it("R-SW-06 100 plugins can be searched by name", () => {
    open();
    expect(screen.getAllByRole("button").filter((button) => button.textContent?.includes("Demo pack"))).toHaveLength(
      100,
    );
    fireEvent.input(screen.getByLabelText("Search plugins"), { target: { value: "Demo pack 88" } });
    const rows = screen.getAllByRole("button").filter((button) => button.textContent?.includes("Demo pack"));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.textContent).toContain("Demo pack 88");
  });

  it("R-SW-06 selecting a plugin calls onSelect with its id", () => {
    const props = open({ plugins: MANY.slice(0, 2) });
    fireEvent.click(screen.getByRole("button", { name: /Demo pack 2/ }));
    expect(props.onSelect).toHaveBeenCalledWith("plugin-2");
  });
});
