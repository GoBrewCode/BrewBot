// @vitest-environment node
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { AgentSummary, PluginSummary } from "@brewbot/contracts/ipc";
import { Effect } from "effect";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CentralAuthOperationError } from "../../main/account/central-auth-effects";
import { PluginLibrary } from "../../main/skills/plugin-library";
import { SkillMarketplaceService } from "../../main/skills/skill-marketplace-service";
import { migrateBrewBotDatabase } from "../brewbot-database-schema";
import { ChannelPlugins } from "./channel-plugins";
import { ChannelPluginStore } from "./channel-plugins-store";

const NOW = "2026-12-23T10:00:00.000Z";
const BOTS = ["bot-lead", "bot-peer", "bot-qc"];

let base: string;
let db: DatabaseSync;
let library: PluginLibrary;
let installer: SkillMarketplaceService;
let plugins: ChannelPlugins;
let store: ChannelPluginStore;
let changes: number;
let networkCalls: number;
const workspaces = new Map<string, string>();

beforeEach(async () => {
  base = await mkdtemp(join(tmpdir(), "channel-plugins-"));
  db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  migrateBrewBotDatabase(db);
  store = new ChannelPluginStore(db);
  changes = 0;
  networkCalls = 0;
  const builtIn = join(base, "built-in");
  await writeSkill(join(builtIn, "skills", "built-in-skill"), "built-in-skill", "Built in.");
  await writeFile(
    join(builtIn, "plugin.json"),
    JSON.stringify({ name: "Built in", version: "1.0.0", description: "T" }),
  );
  library = new PluginLibrary(join(base, "library"), builtIn);
  for (const bot of BOTS) {
    const workspace = join(base, "workspaces", bot);
    await mkdir(workspace, { recursive: true });
    workspaces.set(bot, workspace);
  }
  const offline = <T = never>(): Effect.Effect<T, CentralAuthOperationError> => {
    networkCalls += 1;
    return Effect.fail(new CentralAuthOperationError({ cause: new Error("offline") }));
  };
  installer = new SkillMarketplaceService(
    { requestAuthorized: offline, downloadAuthorized: offline, resolveApiUrl: () => "https://offline.invalid" },
    () => BOTS.map(agentSummary),
  );
  plugins = new ChannelPlugins({
    store,
    source: library,
    installer,
    agentIds: () => BOTS,
    now: () => NOW,
    changed: () => {
      changes += 1;
    },
  });
});

afterEach(async () => {
  db.close();
  await rm(base, { recursive: true, force: true });
});

function agentSummary(id: string): AgentSummary {
  return {
    id,
    provider: "codex",
    name: id,
    title: "Bot",
    description: "",
    notifications: true,
    model: "gpt-5.6-luna",
    reasoningEffort: "medium",
    threadId: `thread-${id}`,
    workspacePath: workspaces.get(id) ?? join(base, "unknown", id),
    preview: "",
    updatedAt: null,
    avatarSeed: id,
    avatarHue: null,
    avatarUrl: null,
  };
}

async function writeSkill(directory: string, name: string, body: string): Promise<void> {
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, "SKILL.md"), `---\nname: ${name}\ndescription: ${body}\n---\n\n# ${name}\n`);
}

async function makePlugin(name: string, slugs: string[], body = "Version one."): Promise<PluginSummary> {
  const folder = join(base, `source-${name}`);
  await mkdir(folder, { recursive: true });
  await writeFile(join(folder, "plugin.json"), JSON.stringify({ name, version: "1.0.0", description: "Test" }));
  for (const slug of slugs) await writeSkill(join(folder, "skills", slug), slug, body);
  const preview = await run(library.preview(folder));
  return run(library.add({ draftId: preview.draftId, skillPaths: preview.skills.map((skill) => skill.path) }));
}

async function editSource(plugin: PluginSummary, slug: string, body: string): Promise<void> {
  const folder = join(base, `source-${plugin.name}`);
  await writeSkill(join(folder, "skills", slug), slug, body);
}

function addChannel(channelId: string, members: string[], archived = false): void {
  db.prepare("INSERT INTO projection_channels (channel_id, channel_json) VALUES (?, ?)").run(
    channelId,
    JSON.stringify({ channelId, name: channelId, members: members.map((agentId) => ({ agentId })), archived }),
  );
}

function setMembers(channelId: string, members: string[]): void {
  db.prepare("UPDATE projection_channels SET channel_json = ? WHERE channel_id = ?").run(
    JSON.stringify({ channelId, name: channelId, members: members.map((agentId) => ({ agentId })) }),
    channelId,
  );
}

function setArchived(channelId: string, archived: boolean): void {
  const row = db.prepare("SELECT channel_json FROM projection_channels WHERE channel_id = ?").get(channelId);
  db.prepare("UPDATE projection_channels SET channel_json = ? WHERE channel_id = ?").run(
    JSON.stringify({ ...JSON.parse(String(row?.channel_json)), archived }),
    channelId,
  );
}

function readText(path: string): Promise<string> {
  return readFile(path, "utf8");
}

function run<A>(effect: Effect.Effect<A, unknown>): Promise<A> {
  return Effect.runPromise(effect);
}

function folderOf(bot: string, slug: string): string {
  return join(workspaces.get(bot) ?? "", ".agents/skills", slug);
}

async function pluginSkillIds(bot: string): Promise<string[]> {
  return (await run(installer.lockedSkillIds(bot))).filter((id) => id.startsWith("plugin:"));
}

describe("R-SW-04 group plugins reach the bots of the group", () => {
  it("R-SW-04 installs every skill of a group plugin into each bot member of the group", async () => {
    addChannel("group-a", ["bot-lead", "bot-peer"]);
    const plugin = await makePlugin("pack-one", ["alpha-skill", "beta-skill"]);

    await run(plugins.install("group-a", plugin.id, plugin.revision));

    for (const bot of ["bot-lead", "bot-peer"]) {
      expect(await pluginSkillIds(bot)).toEqual([`plugin:${plugin.id}:alpha-skill`, `plugin:${plugin.id}:beta-skill`]);
      expect(existsSync(join(folderOf(bot, "alpha-skill"), "SKILL.md"))).toBe(true);
    }
    expect(await pluginSkillIds("bot-qc")).toEqual([]);
    expect(changes).toBeGreaterThan(0);
  });

  it("R-SW-04 gives the plugin of the group to a bot that joins the group", async () => {
    addChannel("group-a", ["bot-lead"]);
    const plugin = await makePlugin("pack-join", ["alpha-skill"]);
    await run(plugins.install("group-a", plugin.id, plugin.revision));

    setMembers("group-a", ["bot-lead", "bot-qc"]);
    await run(plugins.membersChanged(["bot-qc"]));

    expect(await pluginSkillIds("bot-qc")).toEqual([`plugin:${plugin.id}:alpha-skill`]);
  });

  it("R-SW-04 removes the plugin from a bot that leaves the group and keeps its own skill folder", async () => {
    addChannel("group-a", ["bot-lead", "bot-peer"]);
    const plugin = await makePlugin("pack-leave", ["alpha-skill"]);
    await run(plugins.install("group-a", plugin.id, plugin.revision));

    setMembers("group-a", ["bot-lead"]);
    await run(plugins.membersChanged(["bot-peer"]));

    expect(await pluginSkillIds("bot-peer")).toEqual([]);
    expect(existsSync(folderOf("bot-peer", "alpha-skill"))).toBe(false);
    expect(await pluginSkillIds("bot-lead")).toEqual([`plugin:${plugin.id}:alpha-skill`]);
  });

  it("R-SW-04 keeps the plugin on a bot that stays in another group that brings the same plugin", async () => {
    addChannel("group-a", ["bot-peer"]);
    addChannel("group-b", ["bot-peer"]);
    const plugin = await makePlugin("pack-two", ["alpha-skill"]);
    await run(plugins.install("group-a", plugin.id, plugin.revision));
    await run(plugins.install("group-b", plugin.id, plugin.revision));

    setMembers("group-a", []);
    await run(plugins.membersChanged(["bot-peer"]));

    expect(await pluginSkillIds("bot-peer")).toEqual([`plugin:${plugin.id}:alpha-skill`]);
    expect(existsSync(join(folderOf("bot-peer", "alpha-skill"), "SKILL.md"))).toBe(true);
  });

  it("R-SW-04 gives the plugin to a bot added to a group row and takes it from a bot removed from that row", async () => {
    addChannel("group-a", ["bot-lead"]);
    const plugin = await makePlugin("pack-hook", ["alpha-skill"]);
    await run(plugins.install("group-a", plugin.id, plugin.revision));
    await run(plugins.channelChanged("group-a"));

    setMembers("group-a", ["bot-lead", "bot-qc"]);
    await run(plugins.channelChanged("group-a"));
    expect(await pluginSkillIds("bot-qc")).toEqual([`plugin:${plugin.id}:alpha-skill`]);

    setMembers("group-a", ["bot-qc"]);
    await run(plugins.channelChanged("group-a"));
    expect(await pluginSkillIds("bot-lead")).toEqual([]);
    expect(await pluginSkillIds("bot-qc")).toEqual([`plugin:${plugin.id}:alpha-skill`]);
  });

  it("R-SW-04 removes the plugin from the bots of a group when the group removes it", async () => {
    addChannel("group-a", ["bot-lead", "bot-peer"]);
    const plugin = await makePlugin("pack-drop", ["alpha-skill"]);
    await run(plugins.install("group-a", plugin.id, plugin.revision));

    await run(plugins.uninstall("group-a", plugin.id));

    expect(store.forChannel("group-a")).toEqual([]);
    expect(await pluginSkillIds("bot-lead")).toEqual([]);
    expect(await pluginSkillIds("bot-peer")).toEqual([]);
  });

  it("R-SW-04 removes the plugin from the bots when the group is archived and gives it back when restored", async () => {
    addChannel("group-a", ["bot-lead"]);
    const plugin = await makePlugin("pack-archive", ["alpha-skill"]);
    await run(plugins.install("group-a", plugin.id, plugin.revision));

    setArchived("group-a", true);
    await run(plugins.membersChanged(["bot-lead"]));
    expect(await pluginSkillIds("bot-lead")).toEqual([]);

    setArchived("group-a", false);
    await run(plugins.membersChanged(["bot-lead"]));
    expect(await pluginSkillIds("bot-lead")).toEqual([`plugin:${plugin.id}:alpha-skill`]);
  });

  it("R-SW-04 updates every bot that gets the plugin through a group when the plugin changes", async () => {
    addChannel("group-a", ["bot-lead", "bot-peer"]);
    const plugin = await makePlugin("pack-update", ["alpha-skill"]);
    await run(plugins.install("group-a", plugin.id, plugin.revision));

    await editSource(plugin, "alpha-skill", "Version two.");
    const updated = await run(library.update(plugin.id));
    await run(plugins.pluginUpdated(plugin.id, updated.revision));

    for (const bot of ["bot-lead", "bot-peer"]) {
      const installed = await run(installer.listInstalled(bot));
      const skill = installed.find((item) => item.skillId === `plugin:${plugin.id}:alpha-skill`);
      expect(skill?.installedVersion).toBe(updated.revision);
      expect(skill?.description).toBe("Version two.");
    }
  });

  it("R-SW-04 removes a skill from the bots when a new plugin revision no longer has that skill", async () => {
    addChannel("group-a", ["bot-peer"]);
    const plugin = await makePlugin("pack-shrink", ["alpha-skill", "beta-skill"]);
    await run(plugins.install("group-a", plugin.id, plugin.revision));

    const folder = join(base, `source-${plugin.name}`);
    await rm(join(folder, "skills", "beta-skill"), { recursive: true, force: true });
    const updated = await run(library.update(plugin.id));
    await run(plugins.pluginUpdated(plugin.id, updated.revision));

    expect(await pluginSkillIds("bot-peer")).toEqual([`plugin:${plugin.id}:alpha-skill`]);
    expect(existsSync(folderOf("bot-peer", "beta-skill"))).toBe(false);
  });

  it("R-SW-04 keeps the other bots installed when one bot fails, and a retry repairs the failed bot", async () => {
    addChannel("group-a", ["bot-lead", "bot-qc"]);
    const own = folderOf("bot-qc", "alpha-skill");
    await writeSkill(own, "alpha-skill", "Written by the person.");
    const plugin = await makePlugin("pack-fail", ["alpha-skill"]);

    await run(plugins.install("group-a", plugin.id, plugin.revision));

    expect(await pluginSkillIds("bot-lead")).toEqual([`plugin:${plugin.id}:alpha-skill`]);
    expect(await pluginSkillIds("bot-qc")).toEqual([]);
    expect(plugins.statuses("bot-qc")).toEqual([
      expect.objectContaining({ agentId: "bot-qc", pluginId: plugin.id, state: "failed" }),
    ]);
    expect(plugins.statuses("bot-lead")).toEqual([
      { agentId: "bot-lead", pluginId: plugin.id, state: "installed", error: null },
    ]);

    await rm(own, { recursive: true, force: true });
    await run(plugins.retry({ channelId: "group-a" }));

    expect(await pluginSkillIds("bot-qc")).toEqual([`plugin:${plugin.id}:alpha-skill`]);
    expect(plugins.statuses("bot-qc")[0]?.state).toBe("installed");
  });

  it("R-SW-04 repairs a missing skill folder of a bot when the app starts", async () => {
    addChannel("group-a", ["bot-peer"]);
    const plugin = await makePlugin("pack-repair", ["alpha-skill"]);
    await run(plugins.install("group-a", plugin.id, plugin.revision));
    await rm(folderOf("bot-peer", "alpha-skill"), { recursive: true, force: true });

    await run(plugins.startup());

    expect(existsSync(join(folderOf("bot-peer", "alpha-skill"), "SKILL.md"))).toBe(true);
    expect(await pluginSkillIds("bot-peer")).toEqual([`plugin:${plugin.id}:alpha-skill`]);
  });

  it("R-SW-04 ends in the right state when two triggers for the same bot run at the same time", async () => {
    addChannel("group-a", ["bot-peer"]);
    addChannel("group-b", ["bot-peer"]);
    const first = await makePlugin("pack-race-a", ["alpha-skill"]);
    const second = await makePlugin("pack-race-b", ["beta-skill"]);
    await run(plugins.install("group-a", first.id, first.revision));

    await Effect.runPromise(
      Effect.all(
        [
          plugins.install("group-b", second.id, second.revision),
          plugins.uninstall("group-a", first.id),
          plugins.membersChanged(["bot-peer"]),
        ],
        { concurrency: "unbounded" },
      ),
    );

    expect(await pluginSkillIds("bot-peer")).toEqual([`plugin:${second.id}:beta-skill`]);
    expect(existsSync(folderOf("bot-peer", "alpha-skill"))).toBe(false);
  });

  it("R-SW-04 never overwrites or deletes a skill that the person wrote in the bot folder", async () => {
    addChannel("group-a", ["bot-lead"]);
    const own = folderOf("bot-lead", "alpha-skill");
    await writeSkill(own, "alpha-skill", "Mine.");
    const plugin = await makePlugin("pack-own", ["alpha-skill"]);

    await run(plugins.install("group-a", plugin.id, plugin.revision));
    expect(await pluginSkillIds("bot-lead")).toEqual([]);
    expect(await readText(join(own, "SKILL.md"))).toContain("Mine.");

    await run(plugins.uninstall("group-a", plugin.id));
    expect(existsSync(join(own, "SKILL.md"))).toBe(true);
  });

  it("R-SW-04 keeps the changed files of a plugin skill on uninstall and refuses to update it", async () => {
    addChannel("group-a", ["bot-peer"]);
    const plugin = await makePlugin("pack-changed", ["alpha-skill"]);
    await run(plugins.install("group-a", plugin.id, plugin.revision));
    await writeFile(join(folderOf("bot-peer", "alpha-skill"), "SKILL.md"), "Changed by the person.");

    await editSource(plugin, "alpha-skill", "Version two.");
    const updated = await run(library.update(plugin.id));
    await run(plugins.pluginUpdated(plugin.id, updated.revision));
    expect(plugins.statuses("bot-peer")[0]?.state).toBe("failed");
    expect(await readText(join(folderOf("bot-peer", "alpha-skill"), "SKILL.md"))).toContain("Changed by the person.");

    await run(plugins.uninstall("group-a", plugin.id));
    expect(await pluginSkillIds("bot-peer")).toEqual([]);
    expect(await readText(join(folderOf("bot-peer", "alpha-skill"), "SKILL.md"))).toContain("Changed by the person.");
  });

  it("R-SW-04 takes the plugin from a bot that leaves the group in the first change after the app starts", async () => {
    addChannel("group-a", ["bot-lead", "bot-peer"]);
    const plugin = await makePlugin("pack-restart", ["alpha-skill"]);
    await run(plugins.install("group-a", plugin.id, plugin.revision));
    const restarted = new ChannelPlugins({
      store,
      source: library,
      installer,
      agentIds: () => BOTS,
      now: () => NOW,
      changed: () => {},
    });
    await run(restarted.startup());

    setMembers("group-a", ["bot-lead"]);
    await run(restarted.channelChanged("group-a"));

    expect(await pluginSkillIds("bot-peer")).toEqual([]);
    expect(await pluginSkillIds("bot-lead")).toHaveLength(1);
  });

  it("R-SW-04 keeps a package that the person installed for the bot when the plugin of the group goes", async () => {
    addChannel("group-a", ["bot-lead"]);
    const plugin = await makePlugin("pack-twice", ["alpha-skill"]);
    await run(plugins.install("group-a", plugin.id, plugin.revision));
    const lockPath = join(workspaces.get("bot-lead") ?? "", ".brewbot/skills-lock.json");
    const lock = JSON.parse(await readText(lockPath));
    const pluginKey = `plugin:${plugin.id}:alpha-skill`;
    lock.skills["local-skill-own"] = { ...lock.skills[pluginKey], skillId: "local-skill-own" };
    delete lock.skills[pluginKey];
    await writeFile(lockPath, JSON.stringify(lock));

    await run(plugins.retry({ channelId: "group-a" }));
    expect(plugins.statuses("bot-lead")[0]?.state).toBe("installed");
    await run(plugins.uninstall("group-a", plugin.id));

    expect(await run(installer.lockedSkillIds("bot-lead"))).toEqual(["local-skill-own"]);
    expect(existsSync(join(folderOf("bot-lead", "alpha-skill"), "SKILL.md"))).toBe(true);
  });

  it("R-SW-04 reports a changed plugin skill of the current revision as installed, with the groups that bring it", async () => {
    addChannel("group-a", ["bot-lead"]);
    addChannel("group-b", ["bot-lead"]);
    const plugin = await makePlugin("pack-edited", ["alpha-skill"]);
    await run(plugins.install("group-a", plugin.id, plugin.revision));
    await run(plugins.install("group-b", plugin.id, plugin.revision));
    await writeFile(join(folderOf("bot-lead", "alpha-skill"), "SKILL.md"), "Changed by the person.");

    await run(plugins.startup());

    expect(plugins.statuses("bot-lead")[0]).toMatchObject({ state: "installed", error: null });
    const [skill] = await run(plugins.forAgent("bot-lead"));
    expect(skill).toMatchObject({ slug: "alpha-skill", state: "modified" });
    expect(skill?.channels.map((channel) => channel.id)).toEqual(["group-a", "group-b"]);
  });

  it("R-SW-04 keeps a plugin skill that the person switched off off after an update", async () => {
    addChannel("group-a", ["bot-peer"]);
    const plugin = await makePlugin("pack-off", ["alpha-skill"]);
    await run(plugins.install("group-a", plugin.id, plugin.revision));
    await run(
      installer.setEnabled({ agentId: "bot-peer", skillId: `plugin:${plugin.id}:alpha-skill`, enabled: false }),
    );

    await editSource(plugin, "alpha-skill", "Version two.");
    const updated = await run(library.update(plugin.id));
    await run(plugins.pluginUpdated(plugin.id, updated.revision));

    const skill = (await run(installer.listInstalled("bot-peer"))).find((item) => item.skillId.startsWith("plugin:"));
    expect(skill?.enabled).toBe(false);
    expect(skill?.installedVersion).toBe(updated.revision);
  });

  it("R-SW-04 never calls the network for a plugin skill", async () => {
    addChannel("group-a", ["bot-peer"]);
    const plugin = await makePlugin("pack-offline", ["alpha-skill"]);
    await run(plugins.install("group-a", plugin.id, plugin.revision));

    const installed = await run(installer.listInstalled("bot-peer"));

    expect(installed.map((skill) => skill.skillId)).toContain(`plugin:${plugin.id}:alpha-skill`);
    expect(networkCalls).toBe(0);
  });
});

describe("R-SW-05 plugins installed on one bot", () => {
  it("R-SW-05 installs a plugin on one bot only, and the group members keep theirs", async () => {
    addChannel("group-a", ["bot-lead"]);
    const plugin = await makePlugin("pack-own", ["alpha-skill"]);

    await run(plugins.agentInstall("bot-peer", plugin.id, plugin.revision));

    expect(await pluginSkillIds("bot-peer")).toEqual([`plugin:${plugin.id}:alpha-skill`]);
    expect(await pluginSkillIds("bot-lead")).toEqual([]);
    expect(store.agentPluginIds("bot-peer")).toEqual([plugin.id]);
    expect(changes).toBeGreaterThan(0);
  });

  it("R-SW-05 keeps a group plugin on a bot that also has it alone, and removes it from the bot that only got it from the group", async () => {
    addChannel("group-a", ["bot-lead", "bot-peer"]);
    const plugin = await makePlugin("pack-union", ["alpha-skill"]);
    await run(plugins.install("group-a", plugin.id, plugin.revision));
    await run(plugins.agentInstall("bot-lead", plugin.id, plugin.revision));

    await run(plugins.uninstall("group-a", plugin.id));
    expect(await pluginSkillIds("bot-lead")).toEqual([`plugin:${plugin.id}:alpha-skill`]);
    expect(await pluginSkillIds("bot-peer")).toEqual([]);

    await run(plugins.agentUninstall("bot-lead", plugin.id));
    expect(await pluginSkillIds("bot-lead")).toEqual([]);
  });

  it("R-SW-05 keeps a plugin installed on a bot when the bot's own copy is removed but a group still has it", async () => {
    addChannel("group-a", ["bot-lead"]);
    const plugin = await makePlugin("pack-other-way", ["alpha-skill"]);
    await run(plugins.install("group-a", plugin.id, plugin.revision));
    await run(plugins.agentInstall("bot-lead", plugin.id, plugin.revision));

    await run(plugins.agentUninstall("bot-lead", plugin.id));

    expect(await pluginSkillIds("bot-lead")).toEqual([`plugin:${plugin.id}:alpha-skill`]);
    expect(store.agentPluginIds("bot-lead")).toEqual([]);
  });

  it("R-SW-05 lists a bot's own plugin as its own in forAgent, and a group plugin as not its own", async () => {
    addChannel("group-a", ["bot-lead"]);
    const groupPlugin = await makePlugin("pack-group", ["group-skill"]);
    const ownPlugin = await makePlugin("pack-mine", ["mine-skill"]);
    await run(plugins.install("group-a", groupPlugin.id, groupPlugin.revision));
    await run(plugins.agentInstall("bot-lead", ownPlugin.id, ownPlugin.revision));

    const found = await run(plugins.forAgent("bot-lead"));
    const byPlugin = Object.fromEntries(found.map((skill) => [skill.pluginId, skill]));
    expect(byPlugin[groupPlugin.id]).toMatchObject({
      own: false,
      error: null,
      channels: [{ id: "group-a", name: "group-a" }],
    });
    expect(byPlugin[ownPlugin.id]).toMatchObject({ own: true, error: null, channels: [] });
  });

  it("R-SW-05 reports the reason of a failed bot plugin in forAgent and a retry repairs it", async () => {
    const own = folderOf("bot-peer", "alpha-skill");
    await writeSkill(own, "alpha-skill", "Written by the person.");
    const plugin = await makePlugin("pack-retry", ["alpha-skill"]);
    await run(plugins.agentInstall("bot-peer", plugin.id, plugin.revision));

    expect(await run(plugins.forAgent("bot-peer"))).toEqual([
      expect.objectContaining({
        pluginId: plugin.id,
        own: true,
        state: "needs-repair",
        error: expect.stringMatching(/./u),
      }),
    ]);

    await rm(own, { recursive: true, force: true });
    await run(plugins.agentRetry("bot-peer"));

    expect(await run(plugins.forAgent("bot-peer"))).toEqual([
      expect.objectContaining({ pluginId: plugin.id, state: "installed", error: null }),
    ]);
  });

  it("R-SW-05 counts a bot with its own plugin in usage and the members of a group that has it", async () => {
    addChannel("group-a", ["bot-lead"]);
    const plugin = await makePlugin("pack-usage", ["alpha-skill"]);
    await run(plugins.install("group-a", plugin.id, plugin.revision));
    await run(plugins.agentInstall("bot-qc", plugin.id, plugin.revision));

    expect(plugins.usage(plugin.id)).toEqual(["group-a"]);
    expect(plugins.agentUsage(plugin.id)).toEqual(["bot-lead", "bot-qc"]);
    expect(store.wantedPluginIds("bot-qc")).toEqual([plugin.id]);
  });

  it("R-SW-05 updates the revision of a bot's own plugin and removes the plugin from the bot when the library removes it", async () => {
    const plugin = await makePlugin("pack-life", ["alpha-skill"]);
    await run(plugins.agentInstall("bot-peer", plugin.id, plugin.revision));

    await editSource(plugin, "beta-skill", "Version two.");
    const updated = await run(library.update(plugin.id));
    await run(plugins.pluginUpdated(plugin.id, updated.revision));
    expect(store.agentPluginIds("bot-peer")).toEqual([plugin.id]);
    expect(db.prepare("SELECT revision FROM agent_plugins WHERE plugin_id = ?").get(plugin.id)).toEqual({
      revision: String(updated.revision),
    });

    await run(plugins.pluginRemoved(plugin.id));
    expect(store.agentPluginIds("bot-peer")).toEqual([]);
    expect(await pluginSkillIds("bot-peer")).toEqual([]);
  });

  it("R-SW-05 deletes the plugin rows of a bot when the bot is deleted", async () => {
    const plugin = await makePlugin("pack-delete-bot", ["alpha-skill"]);
    await run(plugins.agentInstall("bot-peer", plugin.id, plugin.revision));

    store.removeAgent("bot-peer");

    expect(store.agentPluginIds("bot-peer")).toEqual([]);
    expect(store.wantedPluginIds("bot-peer")).toEqual([]);
  });

  it("R-SW-05 checks that a bot is in the bot list before a bot plugin change", () => {
    expect(plugins.hasAgent("bot-lead")).toBe(true);
    expect(plugins.hasAgent("bot-unknown")).toBe(false);
  });
});
