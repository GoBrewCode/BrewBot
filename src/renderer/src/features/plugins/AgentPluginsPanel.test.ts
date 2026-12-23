import type { AgentPluginSkill, PluginSummary } from "@brewbot/contracts/ipc";
import { describe, expect, it } from "vitest";
import { pluginRows } from "./AgentPluginsPanel";

function plugin(id: string, name: string, version: string): PluginSummary {
  return {
    id,
    name,
    version,
    description: "",
    revision: 1,
    builtIn: false,
    sourcePath: null,
    githubUrl: null,
    skills: [],
    updatedAt: "2026-12-23T10:00:00.000Z",
  };
}

const LIBRARY = [plugin("plugin-own", "Own pack", "1.0.0"), plugin("plugin-group", "Group pack", "2.0.0")];

function skill(overrides: Partial<AgentPluginSkill>): AgentPluginSkill {
  return {
    skillId: "plugin:plugin-own:alpha",
    pluginId: "plugin-own",
    slug: "alpha",
    version: 1,
    state: "installed",
    channels: [],
    own: true,
    error: null,
    ...overrides,
  };
}

describe("R-SW-05 bot plugin rows", () => {
  it("R-SW-05 groups the skills of a plugin into one row, marked as this bot's own", () => {
    const rows = pluginRows(
      [skill({ slug: "alpha" }), skill({ slug: "beta", skillId: "plugin:plugin-own:beta" })],
      LIBRARY,
      "This bot",
    );
    expect(rows).toEqual([
      {
        pluginId: "plugin-own",
        name: "Own pack",
        version: "1.0.0",
        source: "This bot",
        own: true,
        state: "installed",
        error: null,
      },
    ]);
  });

  it("R-SW-05 lists the channel names of a group plugin and reports its failure", () => {
    const rows = pluginRows(
      [
        skill({
          skillId: "plugin:plugin-group:alpha",
          pluginId: "plugin-group",
          own: false,
          channels: [{ id: "group-a", name: "Group A" }],
          error: "Name taken",
        }),
        skill({
          skillId: "plugin:plugin-group:beta",
          pluginId: "plugin-group",
          own: false,
          channels: [
            { id: "group-a", name: "Group A" },
            { id: "group-b", name: "Group B" },
          ],
        }),
      ],
      LIBRARY,
      "This bot",
    );
    expect(rows).toEqual([
      {
        pluginId: "plugin-group",
        name: "Group pack",
        version: "2.0.0",
        source: "Group A, Group B",
        own: false,
        state: "failed",
        error: "Name taken",
      },
    ]);
  });

  it("R-SW-05 keeps the plugin id as the name when the library does not have the plugin", () => {
    const [row] = pluginRows([skill({ pluginId: "plugin-gone" })], LIBRARY, "This bot");
    expect(row).toMatchObject({ name: "plugin-gone", version: "" });
  });
});
