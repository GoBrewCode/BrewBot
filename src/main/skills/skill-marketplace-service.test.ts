// @vitest-environment node
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AgentSummary, PluginSummary } from "@brewbot/contracts/ipc";
import { Effect, Result } from "effect";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CentralAuthOperationError } from "../account/central-auth-effects";
import { PluginLibrary } from "./plugin-library";
import { SkillMarketplaceService } from "./skill-marketplace-service";

let base: string;
let workspace: string;
let library: PluginLibrary;
let installer: SkillMarketplaceService;
let networkCalls: number;

beforeEach(async () => {
  base = await mkdtemp(join(tmpdir(), "skill-marketplace-"));
  workspace = join(base, "bot");
  await mkdir(workspace, { recursive: true });
  const builtIn = join(base, "built-in");
  await writeSkill(join(builtIn, "skills", "built-in-skill"), "built-in-skill");
  await writeFile(
    join(builtIn, "plugin.json"),
    JSON.stringify({ name: "Built in", version: "1.0.0", description: "T" }),
  );
  library = new PluginLibrary(join(base, "library"), builtIn);
  networkCalls = 0;
  const offline = <T = never>(): Effect.Effect<T, CentralAuthOperationError> => {
    networkCalls += 1;
    return Effect.fail(new CentralAuthOperationError({ cause: new Error("offline") }));
  };
  installer = new SkillMarketplaceService(
    { requestAuthorized: offline, downloadAuthorized: offline, resolveApiUrl: () => "https://offline.invalid" },
    () => [agent()],
  );
});

afterEach(async () => {
  await rm(base, { recursive: true, force: true });
});

function agent(): AgentSummary {
  return {
    id: "bot-peer",
    provider: "codex",
    name: "Peer",
    title: "Bot",
    description: "",
    notifications: true,
    model: "gpt-5.6-luna",
    reasoningEffort: "medium",
    threadId: "thread-peer",
    workspacePath: workspace,
    preview: "",
    updatedAt: null,
    avatarSeed: "bot-peer",
    avatarHue: null,
    avatarUrl: null,
  };
}

async function writeSkill(directory: string, name: string, body = "Test skill."): Promise<void> {
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, "SKILL.md"), `---\nname: ${name}\ndescription: ${body}\n---\n\n# ${name}\n`);
}

async function makePlugin(slug: string): Promise<PluginSummary> {
  const folder = join(base, "source");
  await mkdir(folder, { recursive: true });
  await writeFile(join(folder, "plugin.json"), JSON.stringify({ name: "Pack", version: "1.0.0", description: "T" }));
  await writeSkill(join(folder, "skills", slug), slug, "Shared text.");
  const preview = await run(library.preview(folder));
  return run(library.add({ draftId: preview.draftId, skillPaths: preview.skills.map((skill) => skill.path) }));
}

function run<A>(effect: Effect.Effect<A, unknown>): Promise<A> {
  return Effect.runPromise(effect);
}

async function bundleOf(plugin: PluginSummary, slug: string) {
  return run(library.bundle(plugin.id, slug));
}

describe("R-SW-04 installer rules for plugin skills", () => {
  it("R-SW-04 treats a folder that the person wrote with the same content as satisfied and writes no lock entry", async () => {
    const plugin = await makePlugin("same-text");
    await writeSkill(join(workspace, ".agents/skills", "same-text"), "same-text", "Shared text.");
    const { detail, bytes } = await bundleOf(plugin, "same-text");

    const outcome = await run(installer.installPluginSkill({ agentId: "bot-peer", detail, bundle: bytes }));

    expect(outcome).toBe("satisfied");
    expect(await run(installer.lockedSkillIds("bot-peer"))).toEqual([]);
  });

  it("R-SW-04 keeps the same-content folder of the person when a plugin that owned it would be removed", async () => {
    const plugin = await makePlugin("kept-text");
    await writeSkill(join(workspace, ".agents/skills", "kept-text"), "kept-text", "Shared text.");
    const { detail, bytes } = await bundleOf(plugin, "kept-text");
    await run(installer.installPluginSkill({ agentId: "bot-peer", detail, bundle: bytes }));
    await run(installer.uninstall({ agentId: "bot-peer", skillId: detail.id }));

    expect(existsSync(join(workspace, ".agents/skills", "kept-text", "SKILL.md"))).toBe(true);
  });

  it("R-SW-04 refuses to install a plugin skill through the marketplace install path", async () => {
    const plugin = await makePlugin("direct");

    const outcome = await Effect.runPromise(
      Effect.result(installer.install({ agentId: "bot-peer", skillId: `plugin:${plugin.id}:direct` })),
    );

    expect(Result.isFailure(outcome)).toBe(true);
    expect(networkCalls).toBe(0);
  });

  it("R-SW-04 does not write the skill folder of a plugin with different content in the bot folder", async () => {
    const plugin = await makePlugin("clash");
    await writeSkill(join(workspace, ".agents/skills", "clash"), "clash", "Different text.");
    const { detail, bytes } = await bundleOf(plugin, "clash");

    const outcome = await Effect.runPromise(
      Effect.result(installer.installPluginSkill({ agentId: "bot-peer", detail, bundle: bytes })),
    );

    expect(Result.isFailure(outcome)).toBe(true);
    expect(await readFile(join(workspace, ".agents/skills", "clash", "SKILL.md"), "utf8")).toContain("Different text.");
  });
});
