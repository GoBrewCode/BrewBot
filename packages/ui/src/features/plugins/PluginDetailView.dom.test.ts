import type { PluginSummary, PluginUpdatePreview } from "@brewbot/contracts/ipc";
import { cleanup, fireEvent, render, screen } from "@solidjs/testing-library";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PluginDetailView, type PluginDetailViewProps } from "./PluginDetailView";
import type { PluginGroupUsage } from "./plugin-model";

afterEach(cleanup);

const PLUGIN: PluginSummary = {
  id: "plugin-demo",
  name: "Demo writing pack",
  version: "1.2.0",
  description: "Demo skills for drafting text.",
  revision: 1,
  builtIn: false,
  sourcePath: "/Demo/plugins/writing-pack",
  githubUrl: null,
  skills: [{ slug: "demo-draft", name: "demo-draft", description: "Draft a demo text." }],
  updatedAt: "2026-12-20T09:00:00.000Z",
};

const GROUPS: PluginGroupUsage[] = [
  {
    channelId: "group-demo",
    name: "Demo group",
    installed: true,
    bots: [
      { agentId: "bot-lead", name: "Lead bot", state: "installed", error: null },
      { agentId: "bot-qc", name: "QC bot", state: "failed", error: "Name clash." },
    ],
  },
  { channelId: "group-two", name: "Second group", installed: false, bots: [] },
];

function open(overrides: Partial<PluginDetailViewProps> = {}) {
  const props: PluginDetailViewProps = {
    plugin: PLUGIN,
    groups: GROUPS,
    groupsStatus: "ready",
    groupsError: null,
    busy: null,
    actionError: null,
    onBack: vi.fn(),
    onRetryGroups: vi.fn(),
    updatePreview: null,
    onPreviewUpdate: vi.fn(async () => undefined),
    onConfirmUpdate: vi.fn(async () => undefined),
    onCancelUpdate: vi.fn(),
    onRemove: vi.fn(async () => undefined),
    onInstall: vi.fn(),
    onUninstall: vi.fn(),
    onRetry: vi.fn(),
    ...overrides,
  };
  render(() => PluginDetailView(props));
  return props;
}

describe("R-SW-06 plugin detail", () => {
  it("R-SW-06 remove names the groups that lose the plugin, with their bot count", async () => {
    const props = open();
    fireEvent.click(screen.getByRole("button", { name: "Remove plugin" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog.textContent).toContain("Demo group: 2 bots");
    expect(dialog.textContent).not.toContain("Second group");
    expect(props.onRemove).not.toHaveBeenCalled();
  });

  it("R-SW-06 update opens a preview first and installs nothing until it is confirmed", () => {
    const props = open();
    fireEvent.click(screen.getByRole("button", { name: "Update from folder" }));
    expect(props.onPreviewUpdate).toHaveBeenCalledTimes(1);
    expect(props.onConfirmUpdate).not.toHaveBeenCalled();
  });

  it("R-OFFICE-08 a commit missing on one side shows -- and the commit label once", async () => {
    open({
      updatePreview: {
        draftId: "draft-commit",
        pluginId: PLUGIN.id,
        name: PLUGIN.name,
        version: "1.2.0",
        nextVersion: "1.2.1",
        commit: "abcdef1234",
        nextCommit: null,
        sourcePath: "https://github.com/demo/pack",
        added: [],
        removed: [],
        changed: ["demo-draft"],
        scripts: [],
        unsupported: [],
        groups: [],
        bots: [],
      },
    });
    const dialog = await screen.findByRole("dialog");
    expect(dialog.textContent).toContain("Commitabcdef1 → --");
    expect(dialog.textContent?.split("Commit").length).toBe(2);
  });

  it("R-OFFICE-08 a plugin used only by bots still names the bots in the preview", async () => {
    open({
      updatePreview: {
        draftId: "draft-bots-only",
        pluginId: PLUGIN.id,
        name: PLUGIN.name,
        version: "1.2.0",
        nextVersion: "1.2.1",
        commit: null,
        nextCommit: null,
        sourcePath: "/Demo/plugins/writing-pack",
        added: [],
        removed: [],
        changed: ["demo-draft"],
        scripts: [],
        unsupported: [],
        groups: [],
        bots: ["bot-lead"],
      },
    });
    const dialog = await screen.findByRole("dialog");
    expect(dialog.textContent).toContain("1 bot uses this plugin.");
    expect(dialog.textContent).not.toContain("No group uses this plugin");
  });

  it("R-OFFICE-08 the preview names the changes, the groups and the bots before the install", async () => {
    const preview: PluginUpdatePreview = {
      draftId: "draft-update-demo",
      pluginId: PLUGIN.id,
      name: PLUGIN.name,
      version: "1.2.0",
      nextVersion: "1.3.0",
      commit: "abcdef1234",
      nextCommit: "1234567890",
      sourcePath: "https://github.com/demo/pack",
      added: ["new-skill"],
      removed: [],
      changed: ["demo-draft"],
      scripts: ["new-skill/bin/run.sh"],
      unsupported: ["hook"],
      groups: ["group-demo"],
      bots: ["bot-lead", "bot-qc"],
    };
    const props = open({ updatePreview: preview });
    const dialog = await screen.findByRole("dialog");
    expect(dialog.textContent).toContain("Skills added: new-skill");
    expect(dialog.textContent).toContain("New or changed runnable files: new-skill/bin/run.sh");
    expect(dialog.textContent).toContain("Not loaded, so not added: hooks.");
    expect(dialog.textContent).toContain("Demo group");
    expect(dialog.textContent).toContain("2 bots use this plugin.");
    fireEvent.click(screen.getByRole("button", { name: "Update plugin" }));
    expect(props.onConfirmUpdate).toHaveBeenCalledTimes(1);
  });

  it("R-SW-06 the groups list can be searched among 100 groups", () => {
    const many: PluginGroupUsage[] = Array.from({ length: 100 }, (_, index) => ({
      channelId: `group-${index + 1}`,
      name: `Demo group ${index + 1}`,
      installed: false,
      bots: [],
    }));
    open({ groups: many });
    fireEvent.input(screen.getByLabelText("Search groups"), { target: { value: "group 42" } });
    expect(screen.getByText("Demo group 42")).toBeTruthy();
    expect(screen.queryByText("Demo group 43")).toBeNull();
    expect(screen.queryByText("Demo group 4")).toBeNull();
  });

  it("R-SW-06 a built-in plugin has no update or remove action", () => {
    open({ plugin: { ...PLUGIN, builtIn: true, sourcePath: null } });
    expect(screen.queryByRole("button", { name: "Remove plugin" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Update from folder" })).toBeNull();
  });

  it("R-SW-06 Install on a group calls onInstall with that group", () => {
    const props = open();
    fireEvent.click(screen.getByRole("button", { name: "Install" }));
    expect(props.onInstall).toHaveBeenCalledWith("group-two");
  });

  it("R-SW-06 the All plugins back button goes back to the list", () => {
    const props = open();
    fireEvent.click(screen.getByRole("button", { name: "All plugins" }));
    expect(props.onBack).toHaveBeenCalledTimes(1);
  });
});
