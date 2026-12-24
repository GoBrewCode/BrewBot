import { describe, expect, it } from "vitest";
import { allowedNextStates, slpcRole, validateTransition } from "./slpc-rules";
import { SLPC_STATES, SLPC_TYPES, type SlpcRole, type SlpcState, type SlpcType } from "./slpc-schema";

// Expected moves, written by hand from the reqs table (not derived from slpc-rules.ts).
// Each row: from-state → allowed next states. A missing from-state has no moves.
const EXPECTED: Record<SlpcType, Partial<Record<SlpcState, SlpcState[]>>> = {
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

const EXPECTED_ROLE: Record<SlpcType, SlpcRole> = {
  Epic: "supervisor",
  Feature: "lead",
  "User Story": "lead",
  "Technical Story": "lead",
  Task: "peer",
  Bug: "qc",
  Testcase: "qc",
};

describe("R-SB-03 slpc-rules transition table", () => {
  it("R-SB-03 allowedNextStates matches the hand-written table for every type and state", () => {
    for (const type of SLPC_TYPES) {
      for (const state of SLPC_STATES) {
        expect(allowedNextStates(type, state), `${type} from ${state}`).toEqual(EXPECTED[type][state] ?? []);
      }
    }
  });

  it("R-SB-03 validateTransition accepts exactly the expected moves for every type, from and to", () => {
    for (const type of SLPC_TYPES) {
      for (const from of SLPC_STATES) {
        for (const to of SLPC_STATES) {
          const expected = EXPECTED[type][from] ?? [];
          const result = validateTransition(type, from, to);
          const label = `${type}: ${from} -> ${to}`;
          if (from === to) {
            expect(result, label).toEqual({ ok: true, changed: false });
          } else if (expected.includes(to)) {
            expect(result, label).toEqual({ ok: true, changed: true });
          } else {
            expect(result, label).toEqual({ ok: false, code: "error.slpc.transition", allowed: expected });
          }
        }
      }
    }
  });

  it("R-SB-03 treats a move to the same state as ok with no change", () => {
    expect(validateTransition("Task", "Active", "Active")).toEqual({ ok: true, changed: false });
    expect(validateTransition("Task", "Closed", "Closed")).toEqual({ ok: true, changed: false });
  });

  it("R-SB-03 refuses a move out of a final state with an empty allowed list", () => {
    expect(validateTransition("Bug", "Closed", "Active")).toEqual({
      ok: false,
      code: "error.slpc.transition",
      allowed: [],
    });
  });
});

describe("R-SB-03 slpcRole", () => {
  it("R-SB-03 gives each type its SLPC role", () => {
    for (const type of SLPC_TYPES) {
      expect(slpcRole(type), type).toBe(EXPECTED_ROLE[type]);
    }
  });
});
