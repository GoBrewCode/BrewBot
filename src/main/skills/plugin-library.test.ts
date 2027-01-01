import { chmod, mkdir, mkdtemp, readdir, realpath, rm, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BUILT_IN_SLPC_PLUGIN_ID, pluginSkillId } from "@brewbot/contracts/ipc";
import { Effect, Result } from "effect";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PluginLibrary } from "./plugin-library";

let base: string;
let builtIn: string;
let libraryRoot: string;

beforeEach(async () => {
  base = await mkdtemp(join(tmpdir(), "plugin-library-"));
  builtIn = join(base, "built-in");
  libraryRoot = join(base, "library");
  await writeSkill(join(builtIn, "skills", "built-in-skill"), "Built In Skill");
  await writeFile(
    join(builtIn, "plugin.json"),
    JSON.stringify({ name: "Built in", version: "1.0.0", description: "Test" }),
  );
});

afterEach(async () => {
  await rm(base, { recursive: true, force: true });
});

function library(root = libraryRoot, source = builtIn): PluginLibrary {
  return new PluginLibrary(root, source);
}

async function writeSkill(directory: string, name: string, description = "Test skill."): Promise<void> {
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, "SKILL.md"), `---\nname: ${name}\ndescription: ${description}\n---\n\n# ${name}\n`);
}

async function folderWithPlugin(name: string): Promise<string> {
  const folder = join(base, name);
  await mkdir(folder, { recursive: true });
  return folder;
}

const run = <A>(effect: Effect.Effect<A, unknown>) => Effect.runPromise(effect);
const outcome = <A>(effect: Effect.Effect<A, unknown>) => Effect.runPromise(Effect.result(effect));

function failed(result: Result.Result<unknown, unknown>): boolean {
  return Result.isFailure(result);
}

describe("R-SW-02 plugin library", () => {
  it("R-SW-02 lists the built-in plugin first, with its skills and no source folder", async () => {
    const plugins = await run(library().list());
    expect(plugins[0]).toMatchObject({
      id: BUILT_IN_SLPC_PLUGIN_ID,
      name: "Built in",
      version: "1.0.0",
      builtIn: true,
      sourcePath: null,
      revision: 1,
    });
    expect(plugins[0]?.skills.map((skill) => skill.slug)).toEqual(["built-in-skill"]);
  });

  it("R-SW-02 reads name, version and description from plugin.json at the folder root", async () => {
    const folder = await folderWithPlugin("pack-a");
    await writeFile(
      join(folder, "plugin.json"),
      JSON.stringify({ name: "Pack A", version: "2.1.0", description: "Desc" }),
    );
    await writeSkill(join(folder, "skills", "alpha"), "Alpha skill");
    const preview = await run(library().preview(folder));
    expect(preview).toMatchObject({
      name: "Pack A",
      version: "2.1.0",
      description: "Desc",
      sourcePath: await realpath(folder),
    });
  });

  it("R-SW-02 reads the manifest from .claude-plugin/plugin.json when the root has none", async () => {
    const folder = await folderWithPlugin("pack-b");
    await mkdir(join(folder, ".claude-plugin"));
    await writeFile(
      join(folder, ".claude-plugin", "plugin.json"),
      JSON.stringify({ name: "Pack B", version: "0.3.0" }),
    );
    await writeSkill(join(folder, "alpha"), "Alpha skill");
    const preview = await run(library().preview(folder));
    expect(preview).toMatchObject({ name: "Pack B", version: "0.3.0", description: "" });
  });

  it("R-SW-02 uses the folder name, version 0.0.0 and an empty description when no manifest exists", async () => {
    const folder = await folderWithPlugin("bare-folder");
    await writeSkill(join(folder, "alpha"), "Alpha skill");
    const preview = await run(library().preview(folder));
    expect(preview).toMatchObject({ name: "bare-folder", version: "0.0.0", description: "" });
  });

  it("R-SW-02 refuses the whole preview when plugin.json is not valid JSON", async () => {
    const folder = await folderWithPlugin("broken-manifest");
    await writeFile(join(folder, "plugin.json"), "{ not json");
    await writeSkill(join(folder, "alpha"), "Alpha skill");
    expect(failed(await outcome(library().preview(folder)))).toBe(true);
  });

  it("R-SW-02 refuses a folder with no SKILL.md and no relative path", async () => {
    const folder = await folderWithPlugin("empty");
    expect(failed(await outcome(library().preview(folder)))).toBe(true);
    expect(failed(await outcome(library().preview("relative/path")))).toBe(true);
  });

  it("R-SW-02 finds a skill at depth 4 and does not search depth 5", async () => {
    const folder = await folderWithPlugin("deep");
    await writeSkill(join(folder, "a", "b", "c", "d"), "Depth four");
    await writeSkill(join(folder, "a", "b", "c", "d", "e"), "Depth five inside a skill");
    await writeSkill(join(folder, "p", "q", "r", "s", "t"), "Depth five");
    const preview = await run(library().preview(folder));
    expect(preview.skills.map((skill) => skill.path)).toEqual(["a/b/c/d"]);
  });

  it("R-SW-02 skips archive, node_modules and .git folders", async () => {
    const folder = await folderWithPlugin("skipped");
    await writeSkill(join(folder, "archive", "old"), "Archived skill");
    await writeSkill(join(folder, "node_modules", "pkg"), "Package skill");
    await writeSkill(join(folder, ".git", "hooks"), "Git skill");
    await writeSkill(join(folder, "visible"), "Visible skill");
    const preview = await run(library().preview(folder));
    expect(preview.skills.map((skill) => skill.path)).toEqual(["visible"]);
  });

  it("R-SW-02 lists a bad skill with its reason and still lets a good skill be added", async () => {
    const folder = await folderWithPlugin("mixed");
    await mkdir(join(folder, "skills", "bad"), { recursive: true });
    await writeFile(join(folder, "skills", "bad", "SKILL.md"), "---\nname: [broken\n---\n");
    await writeSkill(join(folder, "skills", "good"), "Good skill");
    const lib = library();
    const preview = await run(lib.preview(folder));
    expect(preview.skills.find((skill) => skill.path === "skills/bad")?.problem).toEqual(expect.any(String));
    expect(preview.skills.find((skill) => skill.path === "skills/good")?.problem).toBeNull();
    const added = await run(lib.add({ draftId: preview.draftId, skillPaths: ["skills/good"] }));
    expect(added.skills.map((skill) => skill.slug)).toEqual(["good-skill"]);
    const again = await run(lib.preview(folder));
    expect(failed(await outcome(lib.add({ draftId: again.draftId, skillPaths: ["skills/bad"] })))).toBe(true);
  });

  it("R-SW-02 keeps a skill that the person did not select out of the library, and refuses paths outside the draft", async () => {
    const folder = await folderWithPlugin("choose");
    await writeSkill(join(folder, "alpha"), "Alpha skill");
    await writeSkill(join(folder, "beta"), "Beta skill");
    const lib = library();
    const preview = await run(lib.preview(folder));
    expect(failed(await outcome(lib.add({ draftId: preview.draftId, skillPaths: ["missing"] })))).toBe(true);
    expect(failed(await outcome(lib.add({ draftId: preview.draftId, skillPaths: [] })))).toBe(true);
    const added = await run(lib.add({ draftId: preview.draftId, skillPaths: ["alpha"] }));
    expect(added.skills.map((skill) => skill.slug)).toEqual(["alpha-skill"]);
  });

  it("R-SW-02 update keeps an excluded skill out and includes a new skill", async () => {
    const folder = await folderWithPlugin("update-choice");
    await writeSkill(join(folder, "alpha"), "Alpha skill");
    await writeSkill(join(folder, "beta"), "Beta skill");
    const lib = library();
    const preview = await run(lib.preview(folder));
    const added = await run(lib.add({ draftId: preview.draftId, skillPaths: ["alpha"] }));
    await writeSkill(join(folder, "alpha"), "Alpha skill", "Changed description.");
    const changed = await run(lib.update(added.id));
    expect(changed.revision).toBe(2);
    expect(changed.skills.map((skill) => skill.slug)).toEqual(["alpha-skill"]);
    await writeSkill(join(folder, "gamma"), "Gamma skill");
    const withNew = await run(lib.update(added.id));
    expect(withNew.skills.map((skill) => skill.slug).sort()).toEqual(["alpha-skill", "gamma-skill"]);
  });

  it("R-SW-02 never follows a symlinked folder that leaves the selected folder", async () => {
    const folder = await folderWithPlugin("links-folder");
    const outside = join(base, "outside");
    await writeSkill(join(outside, "secret"), "Secret skill");
    await symlink(join(outside, "secret"), join(folder, "linked"));
    await writeSkill(join(folder, "own"), "Own skill");
    const preview = await run(library().preview(folder));
    expect(preview.skills.find((skill) => skill.path === "linked")?.problem).toEqual(expect.any(String));
    expect(preview.skills.some((skill) => skill.slug === "secret-skill")).toBe(false);
    expect(preview.skills.find((skill) => skill.path === "own")?.problem).toBeNull();
  });

  it("R-SW-02 marks a skill whose SKILL.md is a symlink as a problem", async () => {
    const folder = await folderWithPlugin("links-file");
    const outside = join(base, "outside-file.md");
    await writeFile(outside, "---\nname: Outside\ndescription: Outside.\n---\n");
    await mkdir(join(folder, "tricky"));
    await symlink(outside, join(folder, "tricky", "SKILL.md"));
    await writeSkill(join(folder, "ok"), "Ok skill");
    const preview = await run(library().preview(folder));
    expect(preview.skills.find((skill) => skill.path === "tricky")?.problem).toEqual(expect.any(String));
    expect(preview.skills.find((skill) => skill.path === "ok")?.problem).toBeNull();
  });

  it("R-SW-02 marks a skill that contains a symlink file as a problem", async () => {
    const folder = await folderWithPlugin("links-inside");
    const outside = join(base, "outside-notes.md");
    await writeFile(outside, "notes");
    await writeSkill(join(folder, "with-link"), "With link");
    await symlink(outside, join(folder, "with-link", "notes.md"));
    const preview = await run(library().preview(folder));
    expect(preview.skills.find((skill) => skill.path === "with-link")?.problem).toEqual(expect.any(String));
  });

  it("R-SW-02 marks a skill larger than the 10 MB limit as a problem and keeps the others", async () => {
    const folder = await folderWithPlugin("large");
    await writeSkill(join(folder, "huge"), "Huge skill");
    await writeFile(join(folder, "huge", "data.bin"), Buffer.alloc(11 * 1024 * 1024, 1));
    await writeSkill(join(folder, "small"), "Small skill");
    const preview = await run(library().preview(folder));
    expect(preview.skills.find((skill) => skill.path === "huge")?.problem).toEqual(expect.any(String));
    expect(preview.skills.find((skill) => skill.path === "small")?.problem).toBeNull();
  });

  it("R-SW-02 never runs a script of the plugin when it is previewed, added or bundled", async () => {
    const folder = await folderWithPlugin("runner");
    const marker = join(base, "marker.txt");
    await writeSkill(join(folder, "runner"), "Runner skill");
    await mkdir(join(folder, "runner", "scripts"));
    const script = join(folder, "runner", "scripts", "mark.sh");
    await writeFile(script, `#!/bin/sh\ntouch "${marker}"\n`);
    await chmod(script, 0o755);
    const lib = library();
    const preview = await run(lib.preview(folder));
    const added = await run(lib.add({ draftId: preview.draftId, skillPaths: ["runner"] }));
    await run(lib.bundle(added.id, "runner-skill"));
    await expect(stat(marker)).rejects.toThrow();
  });

  it("R-SW-02 marks the later of two skills with the same slug as a problem", async () => {
    const folder = await folderWithPlugin("duplicate");
    await writeSkill(join(folder, "one"), "Same Name");
    await writeSkill(join(folder, "two"), "Same name");
    const preview = await run(library().preview(folder));
    expect(preview.skills.find((skill) => skill.path === "one")?.problem).toBeNull();
    expect(preview.skills.find((skill) => skill.path === "two")?.problem).toEqual(expect.any(String));
  });

  it("R-SW-02 marks a skill that uses a BrewBot managed slug as a problem", async () => {
    const folder = await folderWithPlugin("managed");
    await writeSkill(join(folder, "data"), "BrewBot Data");
    const preview = await run(library().preview(folder));
    expect(preview.skills[0]?.problem).toEqual(expect.any(String));
  });

  it("R-SW-02 refuses to add the same folder twice, and refuses a draft that was already used", async () => {
    const folder = await folderWithPlugin("twice");
    await writeSkill(join(folder, "alpha"), "Alpha skill");
    const lib = library();
    const first = await run(lib.preview(folder));
    await run(lib.add({ draftId: first.draftId, skillPaths: ["alpha"] }));
    expect(failed(await outcome(lib.add({ draftId: first.draftId, skillPaths: ["alpha"] })))).toBe(true);
    const second = await run(lib.preview(folder));
    expect(failed(await outcome(lib.add({ draftId: second.draftId, skillPaths: ["alpha"] })))).toBe(true);
  });

  it("R-SW-02 update changes the revision only when the content changed, and removes the old revision", async () => {
    const folder = await folderWithPlugin("revisions");
    await writeSkill(join(folder, "alpha"), "Alpha skill");
    const lib = library();
    const preview = await run(lib.preview(folder));
    const added = await run(lib.add({ draftId: preview.draftId, skillPaths: ["alpha"] }));
    expect(added.revision).toBe(1);
    const unchanged = await run(lib.update(added.id));
    expect(unchanged.revision).toBe(1);
    await writeSkill(join(folder, "alpha"), "Alpha skill", "New description.");
    const changed = await run(lib.update(added.id));
    expect(changed.revision).toBe(2);
    expect(changed.skills[0]?.description).toBe("New description.");
    expect((await readdir(join(libraryRoot, added.id))).filter((name) => /^\d+$/.test(name))).toEqual(["2"]);
  });

  it("R-SW-02 update after the folder is gone fails and keeps the last revision", async () => {
    const folder = await folderWithPlugin("gone");
    await writeSkill(join(folder, "alpha"), "Alpha skill");
    const lib = library();
    const preview = await run(lib.preview(folder));
    const added = await run(lib.add({ draftId: preview.draftId, skillPaths: ["alpha"] }));
    await rm(folder, { recursive: true, force: true });
    expect(failed(await outcome(lib.update(added.id)))).toBe(true);
    const plugin = (await run(lib.list())).find((item) => item.id === added.id);
    expect(plugin?.revision).toBe(1);
  });

  it("R-SW-02 removes a user plugin, refuses the built-in plugin, and refuses an unknown or unsafe id", async () => {
    const folder = await folderWithPlugin("removable");
    await writeSkill(join(folder, "alpha"), "Alpha skill");
    const lib = library();
    const preview = await run(lib.preview(folder));
    const added = await run(lib.add({ draftId: preview.draftId, skillPaths: ["alpha"] }));
    await run(lib.remove(added.id));
    expect((await run(lib.list())).map((item) => item.id)).toEqual([BUILT_IN_SLPC_PLUGIN_ID]);
    expect(failed(await outcome(lib.remove(BUILT_IN_SLPC_PLUGIN_ID)))).toBe(true);
    expect(failed(await outcome(lib.get("plugin-00000000-0000-0000-0000-000000000000")))).toBe(true);
    expect(failed(await outcome(lib.remove("../library")))).toBe(true);
    expect(failed(await outcome(lib.get("../built-in")))).toBe(true);
  });

  it("R-SW-02 keeps list usable when a plugin folder has no plugin.json or a leftover newer revision", async () => {
    const folder = await folderWithPlugin("crash");
    await writeSkill(join(folder, "alpha"), "Alpha skill");
    const lib = library();
    const preview = await run(lib.preview(folder));
    const added = await run(lib.add({ draftId: preview.draftId, skillPaths: ["alpha"] }));
    await mkdir(join(libraryRoot, "plugin-00000000-0000-0000-0000-000000000001", "1"), { recursive: true });
    await mkdir(join(libraryRoot, added.id, "2"), { recursive: true });
    const plugins = await run(lib.list());
    expect(plugins.map((item) => item.id).sort()).toEqual([BUILT_IN_SLPC_PLUGIN_ID, added.id].sort());
    const bundle = await run(lib.bundle(added.id, "alpha-skill"));
    expect(bundle.detail.versionId).toBe("1");
  });

  it("R-SW-02 new built-in content makes a new built-in revision and the same content does not", async () => {
    await run(library().list());
    const same = await run(library().list());
    expect(same[0]?.revision).toBe(1);
    const newer = join(base, "built-in-2");
    await writeSkill(join(newer, "skills", "built-in-skill"), "Built In Skill", "Changed by an app update.");
    await writeFile(join(newer, "plugin.json"), JSON.stringify({ name: "Built in", version: "1.1.0" }));
    const updated = await run(library(libraryRoot, newer).list());
    expect(updated[0]).toMatchObject({ revision: 2, version: "1.1.0" });
  });

  it("R-SW-02 bundle returns the skill detail and archive of the current revision", async () => {
    const bundle = await run(library().bundle(BUILT_IN_SLPC_PLUGIN_ID, "built-in-skill"));
    expect(bundle.detail).toMatchObject({
      id: pluginSkillId(BUILT_IN_SLPC_PLUGIN_ID, "built-in-skill"),
      slug: "built-in-skill",
      version: 1,
      versionId: "1",
      category: "other",
    });
    expect(bundle.detail.bundleSha256).toMatch(/^[\da-f]{64}$/u);
    expect(bundle.detail.files).toContain("SKILL.md");
    expect(bundle.detail.instructions).toContain("# Built In Skill");
    expect(bundle.bytes.byteLength).toBeGreaterThan(0);
    expect(failed(await outcome(library().bundle(BUILT_IN_SLPC_PLUGIN_ID, "../plugin.json")))).toBe(true);
  });
});

describe("R-OFFICE-06..08 plugin preview and update", () => {
  it("R-OFFICE-06 lists the files of each skill and flags the runnable ones", async () => {
    const folder = await folderWithPlugin("scripted");
    await writeSkill(join(folder, "runner"), "Runner skill");
    await mkdir(join(folder, "runner", "scripts"), { recursive: true });
    await writeFile(join(folder, "runner", "scripts", "run.sh"), "echo hi\n");
    await chmod(join(folder, "runner", "scripts", "run.sh"), 0o755);
    await writeSkill(join(folder, "docs"), "Docs skill");
    const preview = await run(library().preview(folder));
    const runner = preview.skills.find((skill) => skill.slug === "runner-skill");
    expect(runner?.files).toEqual(["SKILL.md", "scripts/run.sh"]);
    expect(runner?.scripts).toEqual(["scripts/run.sh"]);
    expect(preview.skills.find((skill) => skill.slug === "docs-skill")?.scripts).toEqual([]);
  });

  it("R-OFFICE-06 flags a script by its extension even without the executable bit", async () => {
    const folder = await folderWithPlugin("by-extension");
    await writeSkill(join(folder, "tool"), "Tool skill");
    await writeFile(join(folder, "tool", "helper.py"), "print('x')\n");
    const preview = await run(library().preview(folder));
    expect(preview.skills[0]?.scripts).toEqual(["helper.py"]);
  });

  it("R-OFFICE-07 lists hook, command, agent and MCP parts that BrewBot does not load", async () => {
    const folder = await folderWithPlugin("with-parts");
    await writeSkill(join(folder, "alpha"), "Alpha skill");
    await mkdir(join(folder, "hooks"), { recursive: true });
    await mkdir(join(folder, "agents"), { recursive: true });
    await writeFile(join(folder, ".mcp.json"), "{}");
    await writeFile(
      join(folder, "plugin.json"),
      JSON.stringify({ name: "Parts", version: "1.0.0", commands: "./commands" }),
    );
    const preview = await run(library().preview(folder));
    expect(preview.unsupported).toEqual(["command", "hook", "agent", "mcp"]);
    expect(preview.skills.map((skill) => skill.slug)).toEqual(["alpha-skill"]);
  });

  it("R-OFFICE-07 a package with only hooks and MCP previews with no skill and adds nothing", async () => {
    const folder = await folderWithPlugin("hooks-only");
    await mkdir(join(folder, "hooks"), { recursive: true });
    await writeFile(join(folder, "hooks", "hooks.json"), "{}");
    await writeFile(join(folder, ".mcp.json"), "{}");
    const lib = library();
    const preview = await run(lib.preview(folder));
    expect(preview.skills).toEqual([]);
    expect(preview.unsupported).toEqual(["hook", "mcp"]);
    expect(failed(await outcome(lib.add({ draftId: preview.draftId, skillPaths: [] })))).toBe(true);
    expect((await run(lib.list())).map((item) => item.id)).toEqual([BUILT_IN_SLPC_PLUGIN_ID]);
  });

  it("R-OFFICE-08 previews what an update changes before it is installed", async () => {
    const folder = await folderWithPlugin("diff");
    await writeSkill(join(folder, "alpha"), "Alpha skill");
    await writeSkill(join(folder, "beta"), "Beta skill");
    const lib = library();
    const preview = await run(lib.preview(folder));
    const added = await run(lib.add({ draftId: preview.draftId, skillPaths: ["alpha", "beta"] }));
    await writeSkill(join(folder, "alpha"), "Alpha skill", "Changed.");
    await rm(join(folder, "beta"), { recursive: true, force: true });
    await writeSkill(join(folder, "gamma"), "Gamma skill");
    await mkdir(join(folder, "gamma", "bin"), { recursive: true });
    await writeFile(join(folder, "gamma", "bin", "go.sh"), "true\n");
    const update = await run(lib.previewUpdate(added.id));
    expect(update).toMatchObject({
      pluginId: added.id,
      version: "0.0.0",
      added: ["gamma-skill"],
      removed: ["beta-skill"],
      changed: ["alpha-skill"],
      scripts: ["gamma-skill/bin/go.sh"],
    });
    expect(update.draftId).toEqual(expect.any(String));
    expect((await run(lib.get(added.id))).revision).toBe(1);
  });

  it("R-OFFICE-08 confirming an update installs the content that was previewed, not a newer download", async () => {
    const folder = await folderWithPlugin("previewed");
    await writeSkill(join(folder, "alpha"), "Alpha skill", "Previewed description.");
    const lib = library();
    const preview = await run(lib.preview(folder));
    const added = await run(lib.add({ draftId: preview.draftId, skillPaths: ["alpha"] }));
    await writeSkill(join(folder, "alpha"), "Alpha skill", "Reviewed description.");
    const update = await run(lib.previewUpdate(added.id));
    await writeSkill(join(folder, "alpha"), "Alpha skill", "Newer description.");
    const installed = await run(lib.confirmUpdate(update.draftId ?? ""));
    expect(installed.revision).toBe(2);
    expect(installed.skills[0]?.description).toBe("Reviewed description.");
  });

  it("R-OFFICE-08 an update that was not confirmed, or whose preview expired, keeps the old revision", async () => {
    const folder = await folderWithPlugin("cancelled");
    await writeSkill(join(folder, "alpha"), "Alpha skill");
    const lib = library();
    const preview = await run(lib.preview(folder));
    const added = await run(lib.add({ draftId: preview.draftId, skillPaths: ["alpha"] }));
    await writeSkill(join(folder, "alpha"), "Alpha skill", "Changed.");
    const cancelled = await run(lib.previewUpdate(added.id));
    expect(cancelled.draftId).not.toBeNull();
    expect((await run(lib.get(added.id))).revision).toBe(1);
    const expired = await run(lib.previewUpdate(added.id));
    const now = Date.now();
    vi.spyOn(Date, "now").mockReturnValue(now + 31 * 60 * 1000);
    try {
      expect(failed(await outcome(lib.confirmUpdate(expired.draftId ?? "")))).toBe(true);
    } finally {
      vi.restoreAllMocks();
    }
    expect((await run(lib.get(added.id))).revision).toBe(1);
  });

  it("R-OFFICE-08 says nothing changed when the source matches the installed revision", async () => {
    const folder = await folderWithPlugin("latest");
    await writeSkill(join(folder, "alpha"), "Alpha skill");
    const lib = library();
    const preview = await run(lib.preview(folder));
    const added = await run(lib.add({ draftId: preview.draftId, skillPaths: ["alpha"] }));
    const latest = await run(lib.previewUpdate(added.id));
    expect(latest).toMatchObject({ draftId: null, added: [], removed: [], changed: [], scripts: [] });
    expect((await run(lib.get(added.id))).revision).toBe(1);
  });

  it("R-OFFICE-08 an unreadable installed bundle does not block the update; its scripts count as new", async () => {
    const folder = await folderWithPlugin("broken-bundle");
    await writeSkill(join(folder, "alpha"), "Alpha skill");
    await mkdir(join(folder, "alpha", "scripts"), { recursive: true });
    await writeFile(join(folder, "alpha", "scripts", "run.sh"), "echo one\n");
    const lib = library();
    const preview = await run(lib.preview(folder));
    const added = await run(lib.add({ draftId: preview.draftId, skillPaths: ["alpha"] }));
    await writeFile(join(libraryRoot, added.id, "1", "alpha-skill.zip"), "not a zip");
    await writeSkill(join(folder, "alpha"), "Alpha skill", "Changed.");
    const update = await run(lib.previewUpdate(added.id));
    expect(update.draftId).toEqual(expect.any(String));
    expect(update.changed).toEqual(["alpha-skill"]);
    expect(update.scripts).toEqual(["alpha-skill/scripts/run.sh"]);
  });

  it("R-OFFICE-08 a runnable file that existed before but changed content is listed as new or changed", async () => {
    const folder = await folderWithPlugin("changed-script");
    await writeSkill(join(folder, "alpha"), "Alpha skill");
    await mkdir(join(folder, "alpha", "scripts"), { recursive: true });
    await writeFile(join(folder, "alpha", "scripts", "run.sh"), "echo one\n");
    await writeFile(join(folder, "alpha", "scripts", "keep.sh"), "echo keep\n");
    const lib = library();
    const preview = await run(lib.preview(folder));
    const added = await run(lib.add({ draftId: preview.draftId, skillPaths: ["alpha"] }));
    await writeFile(join(folder, "alpha", "scripts", "run.sh"), "echo two\n");
    const update = await run(lib.previewUpdate(added.id));
    expect(update.changed).toEqual(["alpha-skill"]);
    expect(update.scripts).toEqual(["alpha-skill/scripts/run.sh"]);
  });
});
