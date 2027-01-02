import assert from "node:assert/strict";
import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { type AgentSummary, DEFAULT_AGENT_DEFAULTS } from "@brewbot/contracts/ipc";
import { Effect } from "effect";
import { listBotSkills } from "../../../src/backend/agent/bot-skills";
import { developerInstructions } from "../../../src/backend/agent/developer-instructions";
import type { HomeSkill } from "../../../src/backend/agent/home-skills";
import { claudeWorkspaceSkillPlugin } from "../../../src/backend/providers/claude/claude-workspace-sandbox";

const OUT = resolve(import.meta.dirname, "../../../.brewbot-build/project-skills-e2e");
await mkdir(OUT, { recursive: true });
const root = await mkdtemp(join(OUT, "run-"));
const stateDir = join(root, "state");
const shared = join(root, "shared");
const botA = join(root, "bots", "alpha-bot");
const botB = join(root, "bots", "beta-bot");
const worktree = join(root, "worktrees", "item-1");
const WEIRD = "report writer é+1";

const listing = async (path: string) => (await readdir(join(path, "skills")).catch(() => [])).sort();
const slugs = (skills: readonly HomeSkill[]) => skills.map((skill) => skill.slug).sort();

async function writeSkill(workspace: string, slug: string, description: string) {
  const text = `---\nname: ${slug}\ndescription: ${description}\n---\n\n# ${slug}\n`;
  for (const folder of [".agents", ".claude"]) {
    await mkdir(join(workspace, folder, "skills", slug), { recursive: true });
    await writeFile(join(workspace, folder, "skills", slug, "SKILL.md"), text);
  }
}

function instructionsFor(workspacePath: string, homeSkills: readonly HomeSkill[]) {
  const agent: AgentSummary = {
    id: "agent-1",
    name: "Tester",
    title: "",
    description: "",
    notifications: false,
    provider: "codex",
    model: "gpt-5.5",
    reasoningEffort: "medium",
    threadId: null,
    workspacePath,
    preview: "",
    updatedAt: null,
    avatarSeed: "agent-1",
    avatarHue: null,
    avatarUrl: null,
  };
  return developerInstructions(agent, shared, [], join(root, "automation"), DEFAULT_AGENT_DEFAULTS, {
    platform: "linux",
    sideThread: false,
    passwordVault: false,
    storedMemoryCount: 0,
    sectionTeammates: null,
    projectTask: true,
    homeSkills: [...homeSkills],
    workspaceSkills: [],
  });
}

await writeSkill(botA, "report-writer", "Writes the weekly report.");
await writeSkill(botA, WEIRD, "Unusual name skill.");
await writeSkill(botB, "ledger-helper", "Checks ledger totals.");
await mkdir(worktree, { recursive: true });
await mkdir(shared, { recursive: true });

const checks: string[] = [];

const pluginA = await Effect.runPromise(claudeWorkspaceSkillPlugin(stateDir, botA));
const pluginAgain = await Effect.runPromise(claudeWorkspaceSkillPlugin(stateDir, botA));
assert.equal(pluginAgain.path, pluginA.path);
checks.push("Two threads of one bot get the same plugin folder");

const listedA = await Effect.runPromise(listBotSkills(botA));
assert.deepEqual(slugs(listedA), [WEIRD, "report-writer"].sort());
assert.deepEqual(await listing(pluginA.path), [WEIRD, "report-writer"].sort());
const instructionsA = instructionsFor(worktree, listedA);
assert.equal(instructionsA.split("- report-writer:").length - 1, 1);
assert.ok(instructionsA.includes("- report-writer: Writes the weekly report."));
checks.push("Unusual folder name: listed in the plugin folder and in the instructions, once");

const pluginB = await Effect.runPromise(claudeWorkspaceSkillPlugin(stateDir, botB));
const listedB = await Effect.runPromise(listBotSkills(botB));
assert.notEqual(pluginB.path, pluginA.path);
assert.deepEqual(await listing(pluginB.path), ["ledger-helper"]);
const instructionsB = instructionsFor(worktree, listedB);
assert.ok(instructionsB.includes("ledger-helper") && !instructionsB.includes("report-writer"));
checks.push("Two bots on one project: each has its own plugin folder and instructions");

await rm(root, { recursive: true, force: true });
process.stdout.write(`project-skills-e2e: ${checks.length} checks passed\n${checks.map((c) => `- ${c}`).join("\n")}\n`);
