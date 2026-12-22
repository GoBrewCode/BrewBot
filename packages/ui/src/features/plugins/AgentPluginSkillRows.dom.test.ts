import { cleanup, fireEvent, render, screen } from "@solidjs/testing-library";
import { afterEach, describe, expect, it, vi } from "vitest";
import { type AgentPluginSkillRow, AgentPluginSkillRows } from "./AgentPluginSkillRows";

afterEach(cleanup);

const ROW: AgentPluginSkillRow = {
  skillId: "plugin:plugin-writing:demo-draft",
  name: "demo-draft",
  pluginName: "Demo writing pack",
  groups: [
    { channelId: "group-demo", name: "Demo group" },
    { channelId: "group-two", name: "Second group" },
  ],
  enabled: true,
  disabled: false,
};

function renderRows(overrides: { rows?: AgentPluginSkillRow[]; canToggle?: boolean } = {}) {
  const props = {
    rows: [ROW],
    canToggle: true,
    onToggle: vi.fn(),
    onOpenGroup: vi.fn(),
    ...overrides,
  };
  render(() => AgentPluginSkillRows(props));
  return props;
}

describe("R-SW-18 plugin skills on the bot page", () => {
  it("R-SW-18 a plugin skill shows its plugin and the groups that bring it", () => {
    renderRows();
    expect(screen.getByText("From Demo writing pack")).toBeTruthy();
    expect(screen.getByText("Groups:")).toBeTruthy();
  });

  it("R-SW-18 each group name is a button that opens that group's settings", () => {
    const props = renderRows();
    fireEvent.click(screen.getByRole("button", { name: "Second group" }));
    expect(props.onOpenGroup).toHaveBeenCalledWith("group-two");
    fireEvent.click(screen.getByRole("button", { name: "Demo group" }));
    expect(props.onOpenGroup).toHaveBeenLastCalledWith("group-demo");
  });

  it("R-SW-18 a plugin skill can be switched off but has no remove action", () => {
    const props = renderRows();
    expect(screen.queryByRole("button", { name: /remove|uninstall/i })).toBeNull();
    fireEvent.click(screen.getByRole("switch", { name: "demo-draft" }));
    expect(props.onToggle).toHaveBeenCalledWith(ROW.skillId, false);
  });

  it("R-SW-18 a read-only bot page shows no switch", () => {
    renderRows({ canToggle: false });
    expect(screen.queryByRole("switch")).toBeNull();
  });
});
