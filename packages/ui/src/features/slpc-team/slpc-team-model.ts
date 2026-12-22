import {
  type AgentModelId,
  type AgentProviderId,
  SLPC_ROLES,
  type SlpcRole,
  type SlpcTeamCreateInput,
  type SlpcTeamDefaultSeat,
  type SlpcTeamDefaults,
  type SlpcTeamSeat,
  type SlpcTeamStep,
} from "@brewbot/contracts/ipc";

export const SLPC_TEAM_NAME_LIMIT = 80;
export const SLPC_TEAM_GOAL_LIMIT = 2000;
export const SLPC_TEAM_DEFAULT_NAME = "SLPC team";

export const SLPC_TEAM_STEP_ORDER: readonly SlpcTeamStep[] = ["bots", "group", "roles", "plugin", "harness", "goal"];

export type SeatChoice = { readonly kind: "new" } | { readonly kind: "agent"; readonly agentId: string };

export interface SeatDraft {
  readonly choice: SeatChoice;
  readonly provider: AgentProviderId;
  readonly model: AgentModelId;
}

export type SeatDrafts = Readonly<Record<SlpcRole, SeatDraft>>;

export interface SlpcTeamAgentChoice {
  readonly id: string;
  readonly name: string;
}

export type SlpcTeamStepState = "done" | "running" | "failed" | "waiting";

const UNSIGNED_SEAT: SlpcTeamDefaultSeat = { provider: "claude", model: "" };
const UNSIGNED_SEATS: Readonly<Record<SlpcRole, SlpcTeamDefaultSeat>> = {
  supervisor: UNSIGNED_SEAT,
  lead: UNSIGNED_SEAT,
  peer: UNSIGNED_SEAT,
  qc: UNSIGNED_SEAT,
};

export function seatDraftsFromDefaults(defaults: SlpcTeamDefaults): SeatDrafts {
  const seats = defaults.seats ?? UNSIGNED_SEATS;
  return {
    supervisor: { choice: { kind: "new" }, ...seats.supervisor },
    lead: { choice: { kind: "new" }, ...seats.lead },
    peer: { choice: { kind: "new" }, ...seats.peer },
    qc: { choice: { kind: "new" }, ...seats.qc },
  };
}

export function seatDraftsFromSeats(seats: Readonly<Record<SlpcRole, SlpcTeamSeat>>, fallback: SeatDrafts): SeatDrafts {
  const seat = (role: SlpcRole): SeatDraft => {
    const stored = seats[role];
    if ("agentId" in stored)
      return {
        choice: { kind: "agent", agentId: stored.agentId },
        provider: fallback[role].provider,
        model: fallback[role].model,
      };
    return { choice: { kind: "new" }, provider: stored.provider, model: stored.model };
  };
  return { supervisor: seat("supervisor"), lead: seat("lead"), peer: seat("peer"), qc: seat("qc") };
}

export function seatDraftsFromChoices(drafts: SeatDrafts, role: SlpcRole, choice: SeatChoice): SeatDrafts {
  return { ...drafts, [role]: { ...drafts[role], choice } };
}

export function duplicateAgentSeats(drafts: SeatDrafts): boolean {
  const ids = SLPC_ROLES.flatMap((role) => {
    const choice = drafts[role].choice;
    return choice.kind === "agent" ? [choice.agentId] : [];
  });
  return new Set(ids).size !== ids.length;
}

export function canCreateTeam(input: {
  readonly name: string;
  readonly drafts: SeatDrafts;
  readonly signedIn: readonly AgentProviderId[];
  readonly agents: readonly SlpcTeamAgentChoice[];
}): boolean {
  if (input.name.trim().length === 0 || input.name.trim().length > SLPC_TEAM_NAME_LIMIT) return false;
  if (duplicateAgentSeats(input.drafts)) return false;
  return SLPC_ROLES.every((role) => {
    const seat = input.drafts[role];
    const choice = seat.choice;
    if (choice.kind === "agent") return input.agents.some((agent) => agent.id === choice.agentId);
    return input.signedIn.includes(seat.provider) && seat.model.length > 0;
  });
}

export function toCreateInput(input: {
  readonly teamId: string;
  readonly name: string;
  readonly goal: string;
  readonly drafts: SeatDrafts;
}): SlpcTeamCreateInput {
  const seat = (role: SlpcRole): SlpcTeamSeat => {
    const draft = input.drafts[role];
    if (draft.choice.kind === "agent") return { agentId: draft.choice.agentId };
    return { provider: draft.provider, model: draft.model };
  };
  const goal = input.goal.trim();
  return {
    teamId: input.teamId,
    name: input.name.trim(),
    ...(goal.length > 0 ? { goal } : {}),
    seats: { supervisor: seat("supervisor"), lead: seat("lead"), peer: seat("peer"), qc: seat("qc") },
  };
}

export function stepStates(input: {
  readonly done: readonly SlpcTeamStep[];
  readonly failedStep: SlpcTeamStep | null;
  readonly running: boolean;
}): readonly { readonly step: SlpcTeamStep; readonly state: SlpcTeamStepState }[] {
  let runningAssigned = false;
  return SLPC_TEAM_STEP_ORDER.map((step) => {
    if (input.done.includes(step)) return { step, state: "done" };
    if (step === input.failedStep) return { step, state: "failed" };
    if (input.running && !runningAssigned) {
      runningAssigned = true;
      return { step, state: "running" };
    }
    return { step, state: "waiting" };
  });
}
