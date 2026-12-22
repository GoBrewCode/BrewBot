import { type AgentProviderId, isAgentProvider } from "./agent-providers";
import { type AgentModelId, isAgentModel } from "./ipc-agent-identity";
import { isBoundedString } from "./ipc-bounded-values";
import type { SlpcRole } from "./ipc-slpc-board";
import { SLPC_ROLES } from "./ipc-slpc-board";
import { isDynamicRecord, isOneOf, isString } from "./runtime-values";

export const SLPC_TEAM_STEPS = ["bots", "group", "roles", "plugin", "harness", "goal"] as const;
export type SlpcTeamStep = (typeof SLPC_TEAM_STEPS)[number];

export const SLPC_TEAM_ERROR_CODES = [
  "error.slpcTeam.invalid",
  "error.slpcTeam.seat",
  "error.slpcTeam.provider",
  "error.slpcTeam.model",
  "error.slpcTeam.step",
  "error.slpcTeam.remote",
] as const;
export type SlpcTeamErrorCode = (typeof SLPC_TEAM_ERROR_CODES)[number];

export type SlpcTeamSeat =
  | { readonly agentId: string }
  | {
      readonly provider: AgentProviderId;
      readonly model: AgentModelId;
      readonly providerAccountId?: string;
    };

export interface SlpcTeamCreateInput {
  readonly teamId: string;
  readonly name: string;
  readonly goal?: string;
  readonly seats: Readonly<Record<SlpcRole, SlpcTeamSeat>>;
}

export interface SlpcTeamDefaultSeat {
  readonly provider: AgentProviderId;
  readonly model: AgentModelId;
}

export interface SlpcTeamDefaults {
  readonly provider: AgentProviderId | null;
  readonly seats: Readonly<Record<SlpcRole, SlpcTeamDefaultSeat>> | null;
}

export interface SlpcTeamResult {
  readonly channelId: string;
  readonly agentIds: Readonly<Record<SlpcRole, string>>;
  readonly pluginFailures: readonly { readonly agentId: string; readonly message: string }[];
  readonly goalItemId: number | null;
}

export interface SlpcTeamFailure {
  readonly step: SlpcTeamStep;
  readonly code: SlpcTeamErrorCode;
  readonly message: string;
  readonly seat: SlpcRole | null;
  readonly provider: AgentProviderId | null;
}

export interface SlpcTeamPending {
  readonly teamId: string;
  readonly name: string;
  readonly goal: string | null;
  readonly seats: Readonly<Record<SlpcRole, SlpcTeamSeat>>;
  readonly done: readonly SlpcTeamStep[];
}

export interface SlpcTeamDiscardInput {
  readonly teamId: string;
}

const MAX_TEAM_NAME = 80;
const MAX_TEAM_GOAL = 2000;

export function isSlpcTeamStep(value: unknown): value is SlpcTeamStep {
  return isOneOf(SLPC_TEAM_STEPS, value);
}

export function isSlpcTeamSeat(value: unknown): value is SlpcTeamSeat {
  if (!isDynamicRecord(value)) return false;
  if (typeof value.agentId === "string") return value.agentId.length > 0;
  return isAgentProvider(value.provider) && isAgentModel(value.model);
}

export function isSlpcTeamCreateInput(value: unknown): value is SlpcTeamCreateInput {
  if (!isDynamicRecord(value) || !isString(value.teamId) || !isBoundedString(value.name, MAX_TEAM_NAME)) return false;
  if (value.name.trim().length === 0) return false;
  if (value.goal !== undefined && !isBoundedString(value.goal, MAX_TEAM_GOAL)) return false;
  const seats = value.seats;
  if (!isDynamicRecord(seats)) return false;
  return SLPC_ROLES.every((role) => isSlpcTeamSeat(seats[role]));
}

export function isSlpcTeamDefaults(value: unknown): value is SlpcTeamDefaults {
  if (!isDynamicRecord(value)) return false;
  if (value.provider === null) return value.seats === null;
  const seats = value.seats;
  if (!isAgentProvider(value.provider) || !isDynamicRecord(seats)) return false;
  return SLPC_ROLES.every((role) => {
    const seat = seats[role];
    return isDynamicRecord(seat) && isAgentProvider(seat.provider) && isAgentModel(seat.model);
  });
}

export function isSlpcTeamResult(value: unknown): value is SlpcTeamResult {
  if (!isDynamicRecord(value) || !isString(value.channelId)) return false;
  const agentIds = value.agentIds;
  if (!isDynamicRecord(agentIds) || !SLPC_ROLES.every((role) => isString(agentIds[role]))) return false;
  return (
    Array.isArray(value.pluginFailures) &&
    value.pluginFailures.every(
      (entry) => isDynamicRecord(entry) && isString(entry.agentId) && isString(entry.message),
    ) &&
    (value.goalItemId === null || typeof value.goalItemId === "number")
  );
}

export function isSlpcTeamPending(value: unknown): value is SlpcTeamPending | null {
  if (value === null) return true;
  if (!isDynamicRecord(value) || !isString(value.teamId) || !isString(value.name)) return false;
  if (value.goal !== null && !isBoundedString(value.goal, MAX_TEAM_GOAL)) return false;
  const seats = value.seats;
  return (
    isDynamicRecord(seats) &&
    SLPC_ROLES.every((role) => isSlpcTeamSeat(seats[role])) &&
    Array.isArray(value.done) &&
    value.done.every(isSlpcTeamStep)
  );
}
