import { describe, expect, it, vi } from "vitest";
import { createPluginsController } from "./plugins-controller";
import type { PluginsHost } from "./plugins-port";

function unused(): Promise<never> {
  return Promise.reject(new Error("not used"));
}

describe("R-SW-06 the groups of the selected plugin", () => {
  it("R-SW-06 a click on a plugin loads the groups of that plugin, not of the one before", async () => {
    const groupsUsing = vi.fn(async () => []);
    const host: PluginsHost = {
      list: async () => [],
      preview: unused,
      previewGithub: unused,
      agentInstall: unused,
      agentUninstall: unused,
      agentRetry: unused,
      agentUsage: async () => [],
      add: unused,
      updatePreview: unused,
      update: unused,
      remove: unused,
      groupsUsing,
      groupPlugins: async () => [],
      channelNames: async () => [{ id: "group-a", name: "Group A" }],
      install: unused,
      uninstall: unused,
      retry: unused,
      agentSkills: unused,
      setRole: unused,
      supervisor: async () => null,
      chief: async () => null,
      createCompanyBot: async () => "new-bot",
      roles: async () => [],
      onChanged: () => () => undefined,
    };
    const page = createPluginsController(host, { message: String, agentName: (id) => id });
    page.select("first");
    await vi.waitFor(() => expect(page.groups().map((group) => group.name)).toEqual(["Group A"]));
    page.select("second");
    await vi.waitFor(() => expect(page.groups()).toHaveLength(1));
    expect(groupsUsing.mock.calls).toEqual([["first"], ["second"]]);
    page.dispose();
  });
});
