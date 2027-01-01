import type { PluginPreview, PluginSummary } from "@brewbot/contracts/ipc";
import { createRoot } from "solid-js";
import { describe, expect, it, vi } from "vitest";
import { createPluginsController } from "./plugins-controller";
import type { PluginsHost } from "./plugins-port";

const PLUGIN: PluginSummary = {
  id: "plugin-writing",
  name: "Demo writing pack",
  version: "1.2.0",
  description: "Demo skills.",
  revision: 1,
  builtIn: false,
  sourcePath: "/Demo/writing",
  githubUrl: null,
  skills: [],
  updatedAt: "2026-12-20T09:00:00.000Z",
};

const PREVIEW: PluginPreview = {
  draftId: "draft-1",
  name: "Demo writing pack",
  version: "1.2.0",
  description: "Demo skills.",
  sourcePath: "/Demo/writing",
  unsupported: [],
  skills: [
    {
      path: "/Demo/writing/draft",
      slug: "draft",
      name: "demo-draft",
      description: "",
      problem: null,
      files: [],
      scripts: [],
    },
  ],
};

function fakeHost(overrides: Partial<PluginsHost> = {}): PluginsHost {
  return {
    list: vi.fn(async () => [PLUGIN]),
    preview: vi.fn(async () => PREVIEW),
    add: vi.fn(async () => PLUGIN),
    updatePreview: vi.fn(async () => {
      throw new Error("unused");
    }),
    update: vi.fn(async () => PLUGIN),
    remove: vi.fn(async () => undefined),
    groupsUsing: vi.fn(async () => []),
    groupPlugins: vi.fn(async () => []),
    channelNames: vi.fn(async () => []),
    install: vi.fn(async () => undefined),
    uninstall: vi.fn(async () => undefined),
    retry: vi.fn(async () => undefined),
    agentSkills: vi.fn(async () => []),
    previewGithub: vi.fn(async () => PREVIEW),
    agentInstall: vi.fn(async () => undefined),
    agentUninstall: vi.fn(async () => undefined),
    agentRetry: vi.fn(async () => undefined),
    agentUsage: vi.fn(async () => []),
    setRole: vi.fn(async () => undefined),
    supervisor: async () => null,
    chief: async () => null,
    createCompanyBot: async () => "new-bot",
    roles: async () => [],
    onChanged: vi.fn(() => () => undefined),
    ...overrides,
  };
}

function settle(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

describe("R-SW-06 Add from folder flow", () => {
  it("R-SW-06 cancel after the system dialog does nothing: no add is sent", async () => {
    const host = fakeHost();
    await createRoot(async (dispose) => {
      const page = createPluginsController(host, { message: String, agentName: (id) => id });
      await settle();
      await page.openAdd();
      expect(page.draft()?.draftId).toBe("draft-1");
      page.cancelAdd();
      expect(page.draft()).toBeNull();
      expect(host.add).not.toHaveBeenCalled();
      dispose();
    });
  });

  it("R-SW-06 add sends the draft and the chosen skill paths, then selects the new plugin", async () => {
    const host = fakeHost();
    await createRoot(async (dispose) => {
      const page = createPluginsController(host, { message: String, agentName: (id) => id });
      await settle();
      await page.openAdd();
      await page.confirmAdd(["/Demo/writing/draft"]);
      expect(host.add).toHaveBeenCalledWith({ draftId: "draft-1", skillPaths: ["/Demo/writing/draft"] });
      expect(page.selectedId()).toBe("plugin-writing");
      expect(page.draft()).toBeNull();
      dispose();
    });
  });

  it("R-SW-06 a failed add keeps the dialog open with the error", async () => {
    const host = fakeHost({ add: vi.fn(async () => Promise.reject(new Error("The folder changed."))) });
    await createRoot(async (dispose) => {
      const page = createPluginsController(host, { message: (caught) => String(caught), agentName: (id) => id });
      await settle();
      await page.openAdd();
      await page.confirmAdd(["/Demo/writing/draft"]);
      expect(page.draft()?.draftId).toBe("draft-1");
      expect(page.actionError()).toContain("The folder changed.");
      dispose();
    });
  });
});
