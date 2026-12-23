import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { BUILT_IN_SLPC_PLUGIN_ID } from "@brewbot/contracts/ipc";
import { Effect } from "effect";
import { afterAll, describe, expect, it } from "vitest";
import { SLPC_TOOL_DEFINITIONS } from "../../backend/agent/slpc-board-tool";
import { CHANNEL_TOOL_DEFINITIONS } from "../../backend/channels/channel-tools";
import { PluginLibrary } from "./plugin-library";
import { inspectSkillMarkdown } from "./skill-package";
import { slpcPluginRoot } from "./slpc-plugin-root";

const repository = fileURLToPath(new URL("../../../", import.meta.url));
const pluginRoot = join(repository, "resources", "slpc-plugin");
const skillsRoot = join(pluginRoot, "skills");
const SKILL_NAMES = ["slpc-lead", "slpc-peer", "slpc-protocol", "slpc-qc", "slpc-supervisor"];
const TOOL_NAMES: ReadonlySet<string> = new Set([
  ...SLPC_TOOL_DEFINITIONS.map((tool) => tool.name),
  ...CHANNEL_TOOL_DEFINITIONS.map((tool) => tool.name),
]);
const scratch: string[] = [];

afterAll(async () => {
  await Promise.all(scratch.map((path) => rm(path, { recursive: true, force: true })));
});

async function readSkill(name: string): Promise<string> {
  return readFile(join(skillsRoot, name, "SKILL.md"), "utf8");
}

describe("R-SW-01 built-in SLPC plugin", () => {
  it("R-SW-01 ships exactly the five SLPC skills in a folder named after each skill", async () => {
    const folders = (await readdir(skillsRoot, { withFileTypes: true }))
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();
    expect(folders).toEqual(SKILL_NAMES);
  });

  it("R-SW-01 has a manifest with name, version and description", async () => {
    expect(JSON.parse(await readFile(join(pluginRoot, "plugin.json"), "utf8"))).toMatchObject({
      name: "SLPC",
      version: "1.0.0",
      description: expect.any(String),
    });
  });

  it.each(SKILL_NAMES)(
    "R-SW-01 skill %s passes the skill checker with its folder name and a 40 to 120 line body",
    async (name) => {
      const markdown = await readSkill(name);
      const inspected = inspectSkillMarkdown(markdown);
      expect(inspected.name).toBe(name);
      expect(inspected.slug).toBe(name);
      expect(inspected.files).toEqual(["SKILL.md"]);
      const lines = markdown.split("\n").length;
      expect(lines).toBeGreaterThanOrEqual(40);
      expect(lines).toBeLessThanOrEqual(120);
    },
  );

  it("R-SW-01 names only slpc_ and channel_ tools that the app really has", async () => {
    for (const name of SKILL_NAMES) {
      const mentioned = (await readSkill(name)).match(/\b(?:slpc|channel)_[a-z_]+\b/gu) ?? [];
      expect(mentioned.length).toBeGreaterThan(0);
      for (const tool of mentioned) expect(TOOL_NAMES.has(tool), `${name} names ${tool}`).toBe(true);
    }
  });

  it("R-SW-01 is copied into the packaged app by electron-builder", async () => {
    const config = await readFile(join(repository, "electron-builder.yml"), "utf8");
    expect(config).toContain("from: resources/slpc-plugin\n    to: slpc-plugin");
  });

  it("R-SW-01 resolves the plugin folder in development and in a packaged app", () => {
    expect(slpcPluginRoot(false, "/unused", join(repository, "src", "main"))).toBe(pluginRoot);
    expect(slpcPluginRoot(true, "/Applications/BrewBot/resources", "/unused")).toBe(
      join("/Applications/BrewBot/resources", "slpc-plugin"),
    );
  });

  it("R-SW-01 the library lists the built-in plugin with its five skills", async () => {
    const root = await mkdtemp(join(tmpdir(), "slpc-plugin-"));
    scratch.push(root);
    const plugins = await Effect.runPromise(new PluginLibrary(join(root, "library"), pluginRoot).list());
    expect(plugins[0]).toMatchObject({ id: BUILT_IN_SLPC_PLUGIN_ID, name: "SLPC", version: "1.0.0", builtIn: true });
    expect(plugins[0]?.skills.map((skill) => skill.slug).sort()).toEqual(SKILL_NAMES);
  });
});
