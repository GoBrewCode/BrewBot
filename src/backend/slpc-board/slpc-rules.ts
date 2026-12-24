// Pure rules of the SLPC board: no I/O, no clock, no database. The store calls these before it writes.
import type { SlpcRole, SlpcState, SlpcType } from "./slpc-schema";

export const SLPC_TRANSITION_ERROR = "error.slpc.transition";

type TransitionTable = Readonly<Partial<Record<SlpcState, readonly SlpcState[]>>>;

// Table of allowed moves. A move to the same state is always allowed and is not a change (see
// validateTransition). A state missing from a row has no moves: Closed and Removed are final.
const TRANSITIONS: Readonly<Record<SlpcType, TransitionTable>> = {
  "User Story": {
    New: ["Accepted", "Removed"],
    Accepted: ["Active", "Removed"],
    Active: ["Resolved", "Blocked", "Removed"],
    Blocked: ["Active"],
    Resolved: ["Closed", "Accepted"],
  },
  Task: {
    New: ["Active", "Removed"],
    Active: ["Resolved", "Blocked", "Removed"],
    Blocked: ["Active"],
    Resolved: ["Closed", "Active"],
  },
  Bug: {
    New: ["Active", "Removed"],
    Active: ["Resolved", "Blocked", "Removed"],
    Blocked: ["Active"],
    Resolved: ["Closed", "New"],
  },
  Epic: {
    New: ["Active"],
    Active: ["Resolved", "Blocked"],
    Blocked: ["Active"],
    Resolved: ["Closed"],
  },
  Feature: {
    New: ["Active"],
    Active: ["Resolved", "Blocked", "Removed"],
    Blocked: ["Active"],
    Resolved: ["Closed", "Active"],
  },
  "Technical Story": {
    New: ["Active"],
    Active: ["Resolved", "Blocked"],
    Blocked: ["Active"],
    Resolved: ["Closed", "Active"],
  },
  Testcase: {
    New: ["Active"],
    Active: ["Resolved", "Blocked"],
    Blocked: ["Active"],
    Resolved: ["Closed", "Active"],
  },
};

const ROLES: Readonly<Record<SlpcType, SlpcRole>> = {
  Epic: "supervisor",
  Feature: "lead",
  "User Story": "lead",
  "Technical Story": "lead",
  Task: "peer",
  Bug: "qc",
  Testcase: "qc",
};

export function allowedNextStates(type: SlpcType, state: SlpcState): readonly SlpcState[] {
  return TRANSITIONS[type][state] ?? [];
}

export function slpcRole(type: SlpcType): SlpcRole {
  return ROLES[type];
}

export function defaultAssigneeRole(type: SlpcType): SlpcRole {
  return type === "Bug" ? "peer" : ROLES[type];
}

export type TransitionResult =
  | { readonly ok: true; readonly changed: boolean }
  | { readonly ok: false; readonly code: typeof SLPC_TRANSITION_ERROR; readonly allowed: readonly SlpcState[] };

export function validateTransition(type: SlpcType, from: SlpcState, to: SlpcState): TransitionResult {
  if (from === to) return { ok: true, changed: false };
  const allowed = allowedNextStates(type, from);
  if (allowed.includes(to)) return { ok: true, changed: true };
  return { ok: false, code: SLPC_TRANSITION_ERROR, allowed };
}
