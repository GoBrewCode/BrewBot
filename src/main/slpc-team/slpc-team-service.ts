import type {
  AgentModelId,
  AgentProviderId,
  SlpcRole,
  SlpcTeamCreateInput,
  SlpcTeamDefaults,
  SlpcTeamErrorCode,
  SlpcTeamPending,
  SlpcTeamResult,
  SlpcTeamSeat,
  SlpcTeamStep,
} from "@brewbot/contracts/ipc";
import { SLPC_ROLES, SLPC_TEAM_STEPS } from "@brewbot/contracts/ipc";
import { type SlpcTeamDefaultsInput, type SlpcTeamModelChoice, slpcTeamDefaults } from "./slpc-team-defaults";
import {
  SLPC_TEAM_PLUGIN_ID,
  SLPC_TEAM_ROLE_DESCRIPTIONS,
  SLPC_TEAM_ROLE_NAMES,
  slpcTeamBotName,
} from "./slpc-team-roles";

export interface SlpcTeamAgentEntry {
  readonly id: string;
  readonly name: string;
  readonly avatarSeed: string;
}

export interface SlpcTeamProfileInput {
  readonly name: string;
  readonly title: string;
  readonly description: string;
  readonly avatarSeed: string;
  readonly provider: AgentProviderId;
  readonly model: AgentModelId;
  readonly providerAccountId?: string;
}

export interface SlpcTeamPorts {
  readonly agents: {
    list(): readonly SlpcTeamAgentEntry[];
    createProfile(input: SlpcTeamProfileInput): Promise<{ readonly id: string }>;
  };
  readonly channels: {
    exists(channelId: string): boolean;
    save(input: {
      readonly channelId: string;
      readonly operationId: string;
      readonly name: string;
      readonly members: readonly string[];
      readonly leadAgentId: string;
    }): Promise<void>;
  };
  readonly board: {
    enabled(): Promise<boolean>;
    enable(): Promise<void>;
    roles(channelId: string): Promise<readonly { readonly agentId: string; readonly role: SlpcRole }[]>;
    setRole(channelId: string, agentId: string, role: SlpcRole): Promise<void>;
    goals(channelId: string): Promise<readonly { readonly id: number; readonly title: string }[]>;
    newGoal(channelId: string, title: string, description: string): Promise<number>;
  };
  readonly plugins: {
    install(
      channelId: string,
      pluginId: string,
    ): Promise<readonly { readonly agentId: string; readonly message: string }[]>;
  };
  readonly providers: {
    signedIn(): readonly AgentProviderId[];
    preferred(): AgentProviderId | null;
    models(): readonly SlpcTeamModelChoice[];
    defaultModel(provider: AgentProviderId): AgentModelId;
  };
  readonly record: SlpcTeamRecordStore;
}

export interface SlpcTeamRecordStore {
  load(): Promise<SlpcTeamRecord | null>;
  save(record: SlpcTeamRecord | null): Promise<void>;
}

export interface SlpcTeamRecord {
  readonly version: 1;
  readonly teamId: string;
  readonly name: string;
  readonly goal: string | null;
  readonly seats: Readonly<Record<SlpcRole, SlpcTeamSeat>>;
  readonly agentIds: Partial<Record<SlpcRole, string>>;
  readonly channelId: string | null;
  readonly goalItemId: number | null;
  readonly pluginFailures: SlpcTeamResult["pluginFailures"];
  readonly done: readonly SlpcTeamStep[];
}

export class SlpcTeamError extends Error {
  readonly step: SlpcTeamStep;
  readonly code: SlpcTeamErrorCode;
  readonly seat: SlpcRole | null;
  readonly provider: AgentProviderId | null;

  constructor(options: {
    step: SlpcTeamStep;
    code: SlpcTeamErrorCode;
    message: string;
    seat?: SlpcRole | null;
    provider?: AgentProviderId | null;
  }) {
    super(options.message);
    this.name = "SlpcTeamError";
    this.step = options.step;
    this.code = options.code;
    this.seat = options.seat ?? null;
    this.provider = options.provider ?? null;
  }
}

export interface SlpcTeamService {
  create(input: SlpcTeamCreateInput): Promise<SlpcTeamResult>;
  pending(): Promise<SlpcTeamPending | null>;
  discard(input: { readonly teamId: string }): Promise<void>;
  defaults(): SlpcTeamDefaults;
}

const ROLE_ORDER: readonly SlpcRole[] = SLPC_ROLES;
const GOAL_TITLE_LIMIT = 200;

export function slpcTeamGoalTitle(goal: string): string {
  const line =
    goal
      .split("\n")
      .map((entry) => entry.trim())
      .find((entry) => entry.length > 0) ?? "";
  return Array.from(line).slice(0, GOAL_TITLE_LIMIT).join("");
}

export function slpcTeamAvatarSeed(teamId: string, role: SlpcRole): string {
  return `slpc-team-${teamId}-${role}`;
}

function groupOperationId(teamId: string): string {
  return `slpc-team:${teamId}:group`;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function isComplete(record: SlpcTeamRecord): boolean {
  return SLPC_TEAM_STEPS.every((step) => record.done.includes(step));
}

function toPending(record: SlpcTeamRecord): SlpcTeamPending | null {
  return isComplete(record)
    ? null
    : { teamId: record.teamId, name: record.name, goal: record.goal, seats: record.seats, done: record.done };
}

function completeAgentIds(record: SlpcTeamRecord): Record<SlpcRole, string> {
  const { supervisor, lead, peer, qc } = record.agentIds;
  if (supervisor === undefined || lead === undefined || peer === undefined || qc === undefined)
    throw new Error("The SLPC team record has no bot for every role.");
  return { supervisor, lead, peer, qc };
}

function refuse(
  step: SlpcTeamStep,
  code: SlpcTeamErrorCode,
  message: string,
  seat: SlpcRole | null = null,
  provider: AgentProviderId | null = null,
): never {
  throw new SlpcTeamError({ step, code, message, seat, provider });
}

function validateSeats(input: Pick<SlpcTeamCreateInput, "seats">, ports: SlpcTeamPorts): void {
  const agents = ports.agents.list();
  const used = new Set<string>();
  for (const role of ROLE_ORDER) {
    const seat = input.seats[role];
    if ("agentId" in seat) {
      if (!agents.some((agent) => agent.id === seat.agentId))
        refuse("bots", "error.slpcTeam.seat", `The bot for ${role} does not exist.`, role);
      if (used.has(seat.agentId)) refuse("bots", "error.slpcTeam.seat", `One bot is in two seats.`, role);
      used.add(seat.agentId);
      continue;
    }
    if (!ports.providers.signedIn().includes(seat.provider))
      refuse("bots", "error.slpcTeam.provider", `The provider ${seat.provider} is not signed in.`, role, seat.provider);
    const offered = ports.providers
      .models()
      .some((model) => model.provider === seat.provider && model.id === seat.model);
    if (!offered)
      refuse("bots", "error.slpcTeam.model", `The provider does not offer ${seat.model}.`, role, seat.provider);
  }
}

async function runStep<T>(step: SlpcTeamStep, seat: SlpcRole | null, work: () => Promise<T> | T): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof SlpcTeamError) throw error;
    throw new SlpcTeamError({ step, code: "error.slpcTeam.step", message: errorMessage(error), seat });
  }
}

export function createSlpcTeamService(ports: SlpcTeamPorts): SlpcTeamService {
  const inFlight = new Map<string, Promise<SlpcTeamResult>>();

  async function save(record: SlpcTeamRecord): Promise<SlpcTeamRecord> {
    await ports.record.save(record);
    return record;
  }

  async function createBots(record: SlpcTeamRecord): Promise<SlpcTeamRecord> {
    const ids: Partial<Record<SlpcRole, string>> = { ...record.agentIds };
    let current = record;
    for (const role of ROLE_ORDER) {
      if (ids[role]) continue;
      const seat = record.seats[role];
      if ("agentId" in seat) {
        ids[role] = seat.agentId;
        current = await save({ ...current, agentIds: { ...ids } });
        continue;
      }
      const seed = slpcTeamAvatarSeed(record.teamId, role);
      const existing = await runStep("bots", role, () =>
        ports.agents.list().find((agent) => agent.avatarSeed === seed),
      );
      if (existing) {
        ids[role] = existing.id;
        current = await save({ ...current, agentIds: { ...ids } });
        continue;
      }
      const created = await runStep("bots", role, () =>
        ports.agents.createProfile({
          name: slpcTeamBotName(role, record.name, (name) => ports.agents.list().some((agent) => agent.name === name)),
          title: SLPC_TEAM_ROLE_NAMES[role],
          description: SLPC_TEAM_ROLE_DESCRIPTIONS[role],
          avatarSeed: seed,
          provider: seat.provider,
          model: seat.model,
          ...(seat.providerAccountId ? { providerAccountId: seat.providerAccountId } : {}),
        }),
      );
      ids[role] = created.id;
      current = await save({ ...current, agentIds: { ...ids } });
    }
    return current;
  }

  async function runSteps(record: SlpcTeamRecord): Promise<SlpcTeamResult> {
    let current = await createBots(record);
    const agentIds = completeAgentIds(current);
    const channelId = current.teamId;
    const markDone = async (step: SlpcTeamStep, patch: Partial<SlpcTeamRecord> = {}) => {
      current = await save({ ...current, ...patch, done: [...new Set([...current.done, step])] });
    };
    if (!current.done.includes("bots")) await markDone("bots");

    if (!current.done.includes("group")) {
      await runStep("group", null, async () => {
        if (!ports.channels.exists(channelId))
          await ports.channels.save({
            channelId,
            operationId: groupOperationId(current.teamId),
            name: current.name,
            members: ROLE_ORDER.map((role) => agentIds[role]),
            leadAgentId: agentIds.lead,
          });
      });
      await markDone("group", { channelId });
    }

    if (!current.done.includes("roles")) {
      await runStep("roles", null, async () => {
        const have = await ports.board.roles(channelId);
        for (const role of ROLE_ORDER) {
          if (have.some((entry) => entry.agentId === agentIds[role] && entry.role === role)) continue;
          await ports.board.setRole(channelId, agentIds[role], role);
        }
      });
      await markDone("roles");
    }

    if (!current.done.includes("plugin")) {
      const failures = await runStep("plugin", null, () => ports.plugins.install(channelId, SLPC_TEAM_PLUGIN_ID));
      await markDone("plugin", { pluginFailures: [...failures] });
    }

    if (!current.done.includes("harness")) {
      await runStep("harness", null, async () => {
        if (!(await ports.board.enabled())) await ports.board.enable();
      });
      await markDone("harness");
    }

    if (!current.done.includes("goal")) {
      const goal = current.goal?.trim() ?? "";
      let goalItemId: number | null = current.goalItemId;
      if (goal.length > 0 && goalItemId === null) {
        const title = slpcTeamGoalTitle(goal);
        goalItemId = await runStep("goal", null, async () => {
          const found = (await ports.board.goals(channelId)).find((item) => item.title === title);
          return found ? found.id : ports.board.newGoal(channelId, title, goal);
        });
      }
      await markDone("goal", { goalItemId });
    }

    return {
      channelId,
      agentIds,
      pluginFailures: current.pluginFailures,
      goalItemId: current.goalItemId,
    };
  }

  async function run(input: SlpcTeamCreateInput): Promise<SlpcTeamResult> {
    const stored = await ports.record.load();
    if (stored && stored.teamId !== input.teamId && !isComplete(stored))
      refuse("bots", "error.slpcTeam.invalid", "Another SLPC team is not finished. Continue it or discard it first.");
    if (stored && stored.teamId === input.teamId) {
      if (isComplete(stored)) return storedResult(stored);
      return runSteps(stored);
    }
    validateSeats(input, ports);
    const seatsOk = ROLE_ORDER.every((role) => input.seats[role] !== undefined);
    if (!seatsOk) refuse("bots", "error.slpcTeam.invalid", "Every role needs a seat.");
    const record: SlpcTeamRecord = {
      version: 1,
      teamId: input.teamId,
      name: input.name.trim(),
      goal: input.goal?.trim() || null,
      seats: input.seats,
      agentIds: {},
      channelId: null,
      goalItemId: null,
      pluginFailures: [],
      done: [],
    };
    await save(record);
    return runSteps(record);
  }

  function storedResult(record: SlpcTeamRecord): SlpcTeamResult {
    return {
      channelId: record.channelId ?? record.teamId,
      agentIds: completeAgentIds(record),
      pluginFailures: record.pluginFailures,
      goalItemId: record.goalItemId,
    };
  }

  return {
    create(input) {
      const running = inFlight.get(input.teamId);
      if (running) return running;
      const work = run(input).finally(() => inFlight.delete(input.teamId));
      inFlight.set(input.teamId, work);
      return work;
    },
    async pending() {
      const record = await ports.record.load();
      return record ? toPending(record) : null;
    },
    async discard({ teamId }) {
      const record = await ports.record.load();
      if (record?.teamId === teamId) await ports.record.save(null);
    },
    defaults() {
      const input: SlpcTeamDefaultsInput = {
        signedIn: ports.providers.signedIn(),
        preferred: ports.providers.preferred(),
        models: ports.providers.models(),
        providerDefaultModel: (provider) => ports.providers.defaultModel(provider),
      };
      return slpcTeamDefaults(input);
    },
  };
}
