import type { PluginSummary } from "@brewbot/contracts/ipc";
import {
  filterGroups,
  filterPlugins,
  type PluginGroupUsage,
  pluginsAfterSlpcSwitch,
} from "@brewbot/ui/features/plugins/plugin-model";
import { describe, expect, it } from "vitest";

const plugins: PluginSummary[] = Array.from({ length: 100 }, (_, index) => ({
  id: `plugin-${index + 1}`,
  name: `Demo pack ${index + 1}`,
  version: "1.0.0",
  description: "Demo skills.",
  revision: 1,
  builtIn: false,
  sourcePath: null,
  githubUrl: null,
  skills: [],
  updatedAt: "2026-12-20T09:00:00.000Z",
}));

const groups: PluginGroupUsage[] = Array.from({ length: 100 }, (_, index) => ({
  channelId: `group-${index + 1}`,
  name: `Demo group ${index + 1}`,
  installed: false,
  bots: [],
}));

describe("R-SW-06 search over 100 plugins and 100 groups", () => {
  it("R-SW-06 a query finds the plugin by name among 100", () => {
    expect(filterPlugins(plugins, "pack 88").map((plugin) => plugin.id)).toEqual(["plugin-88"]);
    expect(filterPlugins(plugins, "  ")).toHaveLength(100);
  });

  it("R-SW-06 a query finds the group by name among 100", () => {
    expect(filterGroups(groups, "GROUP 7").map((group) => group.channelId)).toEqual(
      expect.arrayContaining(["group-7", "group-70", "group-71"]),
    );
    expect(filterGroups(groups, "group 42")).toHaveLength(1);
  });
});

describe("R-SW-07 the SLPC switch and the SLPC plugin", () => {
  it("R-SW-07 turning SLPC team on checks the SLPC plugin", () => {
    expect(pluginsAfterSlpcSwitch([], true, false)).toEqual(["slpc"]);
  });

  it("R-SW-07 turning SLPC team off unchecks the SLPC plugin again", () => {
    expect(pluginsAfterSlpcSwitch(["slpc", "plugin-a"], false, false)).toEqual(["plugin-a"]);
  });

  it("R-SW-07 a person's own choice of the SLPC plugin is kept when the switch changes", () => {
    expect(pluginsAfterSlpcSwitch(["plugin-a"], true, true)).toEqual(["plugin-a"]);
    expect(pluginsAfterSlpcSwitch(["slpc"], false, true)).toEqual(["slpc"]);
  });
});
