import { cleanup, fireEvent, render, screen } from "@solidjs/testing-library";
import { afterEach, describe, expect, it, vi } from "vitest";
import { type AgentPluginRow, AgentPluginsSection, type AgentPluginsSectionProps } from "./AgentPluginsSection";

afterEach(cleanup);

const OWN: AgentPluginRow = {
  pluginId: "plugin-own",
  name: "Own pack",
  version: "1.0.0",
  source: "This bot",
  own: true,
  state: "installed",
  error: null,
};
const FROM_GROUP: AgentPluginRow = {
  pluginId: "plugin-group",
  name: "Group pack",
  version: "2.0.0",
  source: "Group A",
  own: false,
  state: "failed",
  error: "This agent already has its own skill named demo-draft.",
};

function open(overrides: Partial<AgentPluginsSectionProps> = {}) {
  const props: AgentPluginsSectionProps = {
    rows: [OWN, FROM_GROUP],
    canEdit: true,
    busy: null,
    error: null,
    onAdd: vi.fn(),
    onRemove: vi.fn(),
    onRetry: vi.fn(),
    onUpdate: vi.fn(),
    onDelete: vi.fn(),
    ...overrides,
  };
  render(() => AgentPluginsSection(props));
  return props;
}

describe("R-SW-05 bot Plugins section", () => {
  it("R-SW-05 shows each plugin with its version, its source and its failure", () => {
    open();
    expect(screen.getByText("Own pack")).toBeTruthy();
    expect(screen.getByText("Version 1.0.0 · This bot")).toBeTruthy();
    expect(screen.getByText("Version 2.0.0 · Group A")).toBeTruthy();
    expect(screen.getByText(/Failed: This agent already has its own skill/u)).toBeTruthy();
  });

  it("R-SW-05 offers Remove only for the bot's own plugin", () => {
    const props = open();
    const removes = screen.getAllByRole("button", { name: "Remove" });
    expect(removes).toHaveLength(1);
    fireEvent.click(removes[0] ?? document.body);
    expect(props.onRemove).toHaveBeenCalledWith("plugin-own");
  });

  it("R-SW-05 Retry reconciles the bot and Add plugin opens the add flow", () => {
    const props = open();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(props.onRetry).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Add plugin" }));
    expect(props.onAdd).toHaveBeenCalledTimes(1);
  });

  it("R-SW-05 has an actions menu for each plugin of the library", () => {
    open();
    expect(screen.getByRole("button", { name: "More actions for Own pack" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "More actions for Group pack" })).toBeTruthy();
  });

  it("R-SW-05 hides every change while the bot cannot be edited, and shows the trust line", () => {
    open({ canEdit: false });
    expect(screen.queryByRole("button", { name: "Add plugin" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Remove" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
    expect(screen.getByText(/Add only sources you trust/u)).toBeTruthy();
  });

  it("R-SW-05 shows the empty text when the bot has no plugin", () => {
    open({ rows: [] });
    expect(screen.getByText("No plugin is installed for this bot.")).toBeTruthy();
  });
});
