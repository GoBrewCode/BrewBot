import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AgentProviderId, SlpcRole, SlpcTeamCreateInput, SlpcTeamSeat } from "@brewbot/contracts/ipc";
import { afterEach, describe, expect, it } from "vitest";
import { createSlpcTeamRecordFile } from "./slpc-team-record-file";
import {
  createSlpcTeamService,
  SlpcTeamError,
  type SlpcTeamPorts,
  type SlpcTeamProfileInput,
  type SlpcTeamRecord,
} from "./slpc-team-service";

const ROLES: SlpcRole[] = ["supervisor", "lead", "peer", "qc"];
const scratch: string[] = [];

afterEach(async () => {
  await Promise.all(scratch.splice(0).map((path) => rm(path, { recursive: true, force: true })));
});

interface Fake {
  ports: SlpcTeamPorts;
  agents: {
    id: string;
    name: string;
    avatarSeed: string;
    provider: AgentProviderId;
    model: string;
    description: string;
  }[];
  calls: Record<string, number>;
  channels: Map<string, { members: readonly string[]; leadAgentId: string }>;
  roles: Map<string, SlpcRole>;
  goals: { id: number; title: string; description: string }[];
  plugin: { enabled: boolean };
  records: { value: SlpcTeamRecord | null; saves: number; failSave: number[] };
  failOnce: Set<string>;
  failAfter: Set<string>;
  signedIn: AgentProviderId[];
}

function makeFake(
  options: { signedIn?: AgentProviderId[]; models?: { provider: AgentProviderId; id: string }[] } = {},
): Fake {
  const signedIn: AgentProviderId[] = options.signedIn ?? ["claude"];
  const agents: Fake["agents"] = [];
  const calls: Record<string, number> = {};
  const channels: Fake["channels"] = new Map();
  const roles: Fake["roles"] = new Map();
  const goals: Fake["goals"] = [];
  const plugin: Fake["plugin"] = { enabled: false };
  const records: Fake["records"] = { value: null, saves: 0, failSave: [] };
  const failOnce: Set<string> = new Set();
  const failAfter: Set<string> = new Set();
  const count = (name: string) => {
    calls[name] = (calls[name] ?? 0) + 1;
    if (failOnce.has(name)) {
      failOnce.delete(name);
      throw new Error(`${name} failed once`);
    }
  };
  let nextId = 1;
  const ports: SlpcTeamPorts = {
    agents: {
      list: () => agents.map((agent) => ({ id: agent.id, name: agent.name, avatarSeed: agent.avatarSeed })),
      createProfile: async (input: SlpcTeamProfileInput) => {
        count("createProfile");
        const id = `agent-${nextId++}`;
        agents.push({
          id,
          name: input.name,
          avatarSeed: input.avatarSeed,
          provider: input.provider,
          model: input.model,
          description: input.description,
        });
        return { id };
      },
    },
    channels: {
      exists: (channelId) => channels.has(channelId),
      save: async (input) => {
        count("channelSave");
        channels.set(input.channelId, { members: input.members, leadAgentId: input.leadAgentId });
      },
    },
    board: {
      enabled: async () => plugin.enabled,
      enable: async () => {
        count("enable");
        plugin.enabled = true;
      },
      roles: async () => [...roles.entries()].map(([agentId, role]) => ({ agentId, role })),
      setRole: async (_channelId, agentId, role) => {
        count("setRole");
        roles.set(agentId, role);
      },
      goals: async () => goals,
      newGoal: async (_channelId, title, description) => {
        count("newGoal");
        const id = goals.length + 1;
        goals.push({ id, title, description });
        if (failAfter.has("newGoal")) {
          failAfter.delete("newGoal");
          throw new Error("newGoal failed after the goal was made");
        }
        return id;
      },
    },
    plugins: {
      install: async () => {
        count("pluginInstall");
        return [];
      },
    },
    providers: {
      signedIn: () => signedIn,
      preferred: () => signedIn[0] ?? null,
      models: () =>
        options.models ?? [
          { provider: "claude", id: "claude-opus-5-5" },
          { provider: "claude", id: "claude-haiku-5-5" },
        ],
      defaultModel: (provider) => (provider === "claude" ? "claude-haiku-5-5" : "default-model"),
    },
    record: {
      load: async () => records.value,
      save: async (record) => {
        records.saves += 1;
        if (records.failSave.includes(records.saves)) throw new Error("record write failed");
        records.value = record;
      },
    },
  };
  return { agents, calls, channels, roles, goals, plugin, records, failOnce, failAfter, signedIn, ports };
}

function newBots(teamId: string): SlpcTeamCreateInput {
  const seat = (provider: "claude", model: string): SlpcTeamSeat => ({ provider, model });
  return {
    teamId,
    name: "SLPC team",
    goal: "Demo goal",
    seats: {
      supervisor: seat("claude", "claude-opus-5-5"),
      lead: seat("claude", "claude-opus-5-5"),
      peer: seat("claude", "claude-haiku-5-5"),
      qc: seat("claude", "claude-haiku-5-5"),
    },
  };
}

async function failure(promise: Promise<unknown>): Promise<SlpcTeamError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof SlpcTeamError) return error;
    throw error;
  }
  throw new Error("expected a SlpcTeamError");
}

describe("R-SW-08 create SLPC team service", () => {
  it("R-SW-08 creates four new bots, a group led by Lead, roles, plugin, Harness and the goal", async () => {
    const fake = makeFake();
    const service = createSlpcTeamService(fake.ports);
    const result = await service.create(newBots("team-1"));
    expect(fake.agents.map((agent) => agent.name)).toEqual(["Supervisor", "Lead", "Peer", "QC"]);
    expect(fake.agents[0]?.description).toContain("slpc-supervisor");
    expect(fake.calls.createProfile).toBe(4);
    expect(fake.channels.get(result.channelId)?.leadAgentId).toBe(result.agentIds.lead);
    expect(fake.calls.channelSave).toBe(1);
    expect(fake.roles.size).toBe(4);
    expect(fake.plugin.enabled).toBe(true);
    expect(result.goalItemId).toBe(1);
    expect(result.pluginFailures).toEqual([]);
  });

  it("R-SW-08 uses existing bots in seats and creates only the new ones", async () => {
    const fake = makeFake();
    fake.agents.push({
      id: "old-lead",
      name: "Old lead",
      avatarSeed: "x",
      provider: "claude",
      model: "m",
      description: "",
    });
    const service = createSlpcTeamService(fake.ports);
    const input = newBots("team-2");
    const result = await service.create({ ...input, seats: { ...input.seats, lead: { agentId: "old-lead" } } });
    expect(result.agentIds.lead).toBe("old-lead");
    expect(fake.calls.createProfile).toBe(3);
    expect(fake.channels.get(result.channelId)?.leadAgentId).toBe("old-lead");
  });

  it("R-SW-08 finishes after a failure at each step without a second bot, group or goal", async () => {
    for (const step of ["channelSave", "setRole", "pluginInstall", "newGoal"]) {
      const fake = makeFake();
      const service = createSlpcTeamService(fake.ports);
      fake.failOnce.add(step);
      await expect(service.create(newBots(`team-fail-${step}`))).rejects.toBeInstanceOf(SlpcTeamError);
      const result = await service.create(newBots(`team-fail-${step}`));
      expect(fake.agents).toHaveLength(4);
      expect(fake.channels.size).toBe(1);
      expect(fake.goals).toHaveLength(1);
      expect(result.goalItemId).toBe(1);
    }
  });

  it("R-SW-08 reports the failing step and keeps the unfinished record for a retry", async () => {
    const fake = makeFake();
    const service = createSlpcTeamService(fake.ports);
    fake.failOnce.add("channelSave");
    const error = await failure(service.create(newBots("team-step")));
    expect(error.step).toBe("group");
    expect(error.code).toBe("error.slpcTeam.step");
    expect(await service.pending()).toEqual({
      teamId: "team-step",
      name: "SLPC team",
      goal: "Demo goal",
      seats: newBots("team-step").seats,
      done: ["bots"],
    });
  });

  it("R-SW-08 shows the name, goal and seats of an unfinished team when it continues after a restart", async () => {
    const fake = makeFake();
    const service = createSlpcTeamService(fake.ports);
    fake.failOnce.add("channelSave");
    await expect(service.create(newBots("team-shown"))).rejects.toBeInstanceOf(SlpcTeamError);
    const pending = await service.pending();
    expect(pending?.name).toBe("SLPC team");
    expect(pending?.goal).toBe("Demo goal");
    expect(pending?.seats.lead).toEqual({ provider: "claude", model: "claude-opus-5-5" });
    expect(pending?.seats.qc).toEqual({ provider: "claude", model: "claude-haiku-5-5" });
  });

  it("R-SW-08 puts the first line, at most 200 characters, in the goal title and the full text in the description", async () => {
    const fake = makeFake();
    const service = createSlpcTeamService(fake.ports);
    const long = "L".repeat(250);
    const goal = `\n  ${long}\nSecond line of the goal`;
    await service.create({ ...newBots("team-title"), goal });
    expect(fake.goals).toHaveLength(1);
    expect(fake.goals[0]?.title).toBe("L".repeat(200));
    expect(fake.goals[0]?.description).toBe(goal.trim());
  });

  it("R-SW-08 keeps one goal when the goal step fails after the goal exists and the team continues", async () => {
    const fake = makeFake();
    const service = createSlpcTeamService(fake.ports);
    const goal = "Line one of a long goal\nLine two\nLine three";
    fake.failAfter.add("newGoal");
    await expect(service.create({ ...newBots("team-goal"), goal })).rejects.toBeInstanceOf(SlpcTeamError);
    expect(fake.goals).toHaveLength(1);
    const result = await service.create({ ...newBots("team-goal"), goal });
    expect(fake.goals).toHaveLength(1);
    expect(result.goalItemId).toBe(1);
  });

  it("R-SW-08 continues after a restart with a new service instance on the same record file", async () => {
    const directory = await mkdtemp(join(tmpdir(), "slpc-team-"));
    scratch.push(directory);
    const fake = makeFake();
    const store = createSlpcTeamRecordFile(join(directory, "slpc-team.json"));
    const first = createSlpcTeamService({ ...fake.ports, record: store });
    fake.failOnce.add("newGoal");
    await expect(first.create(newBots("team-restart"))).rejects.toBeInstanceOf(SlpcTeamError);
    const second = createSlpcTeamService({
      ...fake.ports,
      record: createSlpcTeamRecordFile(join(directory, "slpc-team.json")),
    });
    expect(await second.pending()).not.toBeNull();
    const result = await second.create(newBots("team-restart"));
    expect(fake.agents).toHaveLength(4);
    expect(fake.goals).toHaveLength(1);
    expect(result.goalItemId).toBe(1);
  });

  it("R-SW-08 does not create a second bot when the app stops after a bot is made and before the record is written", async () => {
    const fake = makeFake();
    fake.records.failSave = [3];
    const service = createSlpcTeamService(fake.ports);
    await expect(service.create(newBots("team-crash"))).rejects.toThrow();
    fake.records.failSave = [];
    const result = await service.create(newBots("team-crash"));
    expect(fake.agents).toHaveLength(4);
    expect(result.agentIds.supervisor).toBe(fake.agents[0]?.id);
  });

  it("R-SW-08 writes nothing when the provider is not signed in and names the seat and the provider", async () => {
    const fake = makeFake({ signedIn: [] });
    const service = createSlpcTeamService(fake.ports);
    const error = await failure(service.create(newBots("team-signed-out")));
    expect(error.code).toBe("error.slpcTeam.provider");
    expect(error.seat).toBe("supervisor");
    expect(error.provider).toBe("claude");
    expect(fake.agents).toHaveLength(0);
    expect(fake.records.saves).toBe(0);
  });

  it("R-SW-08 refuses the same bot in two seats before any write", async () => {
    const fake = makeFake();
    fake.agents.push({
      id: "shared",
      name: "Shared",
      avatarSeed: "y",
      provider: "claude",
      model: "m",
      description: "",
    });
    const service = createSlpcTeamService(fake.ports);
    const input = newBots("team-dup");
    const error = await failure(
      service.create({ ...input, seats: { ...input.seats, peer: { agentId: "shared" }, qc: { agentId: "shared" } } }),
    );
    expect(error.code).toBe("error.slpcTeam.seat");
    expect(fake.records.saves).toBe(0);
    expect(fake.calls.createProfile).toBeUndefined();
  });

  it("R-SW-08 runs one create per teamId when two calls overlap", async () => {
    const fake = makeFake();
    const service = createSlpcTeamService(fake.ports);
    const [first, second] = await Promise.all([
      service.create(newBots("team-same")),
      service.create(newBots("team-same")),
    ]);
    expect(first).toEqual(second);
    expect(fake.agents).toHaveLength(4);
  });

  it("R-SW-08 discard forgets only the record with the same teamId and deletes no bot", async () => {
    const fake = makeFake();
    const service = createSlpcTeamService(fake.ports);
    fake.failOnce.add("setRole");
    await expect(service.create(newBots("team-discard"))).rejects.toBeInstanceOf(SlpcTeamError);
    await service.discard({ teamId: "other" });
    expect(await service.pending()).not.toBeNull();
    await service.discard({ teamId: "team-discard" });
    expect(await service.pending()).toBeNull();
    expect(fake.agents).toHaveLength(4);
  });
});

describe("R-SW-08 defaults for the signed-in provider", () => {
  it("R-SW-08 picks the newest Opus for Supervisor and Lead and the newest Haiku for Peer and QC, even when the list is not sorted", () => {
    const fake = makeFake({
      models: [
        { provider: "claude", id: "claude-haiku-5-5" },
        { provider: "claude", id: "claude-opus-5" },
        { provider: "claude", id: "claude-opus-5-6" },
        { provider: "claude", id: "claude-haiku-5-4" },
      ],
    });
    const defaults = createSlpcTeamService(fake.ports).defaults();
    expect(defaults.provider).toBe("claude");
    expect(defaults.seats?.supervisor.model).toBe("claude-opus-5-6");
    expect(defaults.seats?.lead.model).toBe("claude-opus-5-6");
    expect(defaults.seats?.peer.model).toBe("claude-haiku-5-5");
    expect(defaults.seats?.qc.model).toBe("claude-haiku-5-5");
  });

  it("R-SW-08 uses the default model of another signed-in provider for every seat", () => {
    const fake = makeFake({ signedIn: ["codex"] });
    const defaults = createSlpcTeamService(fake.ports).defaults();
    expect(defaults.provider).toBe("codex");
    for (const role of ROLES) expect(defaults.seats?.[role]).toEqual({ provider: "codex", model: "default-model" });
  });

  it("R-SW-08 returns no provider when none is signed in", () => {
    const fake = makeFake({ signedIn: [] });
    expect(createSlpcTeamService(fake.ports).defaults()).toEqual({ provider: null, seats: null });
  });
});
