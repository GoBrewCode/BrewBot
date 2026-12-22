import { cleanup, fireEvent, render, screen } from "@solidjs/testing-library";
import { afterEach, describe, expect, it, vi } from "vitest";
import { type AgentPluginSkillRow, AgentPluginSkillRows } from "./AgentPluginSkillRows";

afterEach(cleanup);

const ROW: AgentPluginSkillRow = {
  skillId: "plugin:plugin-writing:demo-draft",
  name: "demo-draft",
  pluginName: "Demo writing pack",
  groups: ["Demo group", "Second group"],
  enabled: true,
  disabled: false,
};

describe("R-SW-18 plugin skills on the bot page", () => {
  it("R-SW-18 a plugin skill shows its plugin and the groups that bring it", () => {
    render(() => AgentPluginSkillRows({ rows: [ROW], canToggle: true, onToggle: vi.fn() }));
    expect(screen.getByText("From Demo writing pack")).toBeTruthy();
    expect(screen.getByText("Groups: Demo group, Second group")).toBeTruthy();
  });

  it("R-SW-18 a plugin skill can be switched off but has no remove action", () => {
    const onToggle = vi.fn();
    render(() => AgentPluginSkillRows({ rows: [ROW], canToggle: true, onToggle }));
    expect(screen.queryByRole("button", { name: /remove|uninstall/i })).toBeNull();
    fireEvent.click(screen.getByRole("switch", { name: "demo-draft" }));
    expect(onToggle).toHaveBeenCalledWith(ROW.skillId, false);
  });

  it("R-SW-18 a read-only bot page shows no switch", () => {
    render(() => AgentPluginSkillRows({ rows: [ROW], canToggle: false, onToggle: vi.fn() }));
    expect(screen.queryByRole("switch")).toBeNull();
  });
});
