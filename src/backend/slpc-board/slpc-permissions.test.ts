// @vitest-environment node
import { describe, expect, it } from "vitest";
import { type SlpcBotCaller, slpcBotRefusal } from "./slpc-permissions";
import type { SlpcRole, SlpcState, SlpcType, SlpcWorkItem } from "./slpc-schema";

const ALL_TYPES: readonly SlpcType[] = ["Epic", "Feature", "User Story", "Technical Story", "Task", "Bug", "Testcase"];
const ROLES: readonly SlpcRole[] = ["supervisor", "chief", "lead", "peer", "qc"];
const ROLE_REFUSAL = "error.slpc.role";

function item(overrides: Partial<SlpcWorkItem> = {}): SlpcWorkItem {
  return {
    id: 7,
    type: "Task",
    title: "Demo task",
    description: "",
    acceptanceCriteria: "",
    state: "New",
    priority: "P2",
    severity: null,
    parentId: null,
    assigneeAgentId: "bot-own",
    assigneeLabel: null,
    worktreePath: null,
    worktreeBranch: null,
    specPath: null,
    channelId: "group-demo",
    rootTaskId: null,
    approvedAt: "2026-12-23T00:00:00.000Z",
    approvedBy: "person-demo",
    goal: false,
    taskOutcome: null,
    qcTaskId: null,
    createdAt: "2026-12-23T00:00:00.000Z",
    updatedAt: "2026-12-23T00:00:00.000Z",
    ...overrides,
  };
}

function caller(role: SlpcRole | null, groupHasRoles = true): SlpcBotCaller {
  return { agentId: "bot-own", role, groupHasRoles };
}

describe("R-SW-09 role matrix: create and intake by type", () => {
  const CREATE_ALLOWED: Record<SlpcRole, readonly SlpcType[]> = {
    supervisor: ["Epic", "Feature", "User Story", "Technical Story", "Task", "Bug", "Testcase"],
    chief: ["Epic", "Feature"],
    lead: ["Epic", "Feature", "User Story", "Technical Story", "Task", "Bug", "Testcase"],
    peer: ["Bug"],
    qc: ["Bug", "Testcase"],
  };

  for (const role of ROLES) {
    for (const type of ALL_TYPES) {
      const allowed = CREATE_ALLOWED[role].includes(type);
      it(`R-SW-09 ${role} ${allowed ? "may" : "may not"} create a ${type}`, () => {
        expect(
          slpcBotRefusal({
            caller: caller(role),
            action: { kind: "create", type, title: "Demo" },
            item: null,
          }),
        ).toBe(allowed ? null : ROLE_REFUSAL);
      });
      it(`R-SW-09 ${role} ${allowed ? "may" : "may not"} record an intake of a ${type}`, () => {
        expect(
          slpcBotRefusal({
            caller: caller(role),
            action: { kind: "intake", workType: type, summary: "Demo", lane: "normal", createItem: false },
            item: null,
          }),
        ).toBe(allowed ? null : ROLE_REFUSAL);
      });
    }
  }
});

describe("R-SW-09 role matrix: update and assign", () => {
  it("R-SW-09 supervisor and lead may update and assign any item", () => {
    for (const role of ["supervisor", "lead"] as const) {
      for (const type of ALL_TYPES) {
        expect(
          slpcBotRefusal({
            caller: caller(role),
            action: { kind: "update", itemId: 7, priority: "P1" },
            item: item({ type, assigneeAgentId: "someone-else" }),
          }),
        ).toBe(null);
        expect(
          slpcBotRefusal({
            caller: caller(role),
            action: { kind: "assign", itemId: 7, assignee: { agentId: "bot-x" } },
            item: item({ type, assigneeAgentId: "someone-else" }),
          }),
        ).toBe(null);
      }
    }
  });

  it("R-SW-09 peer and qc may update only their own item and may assign none", () => {
    for (const role of ["peer", "qc"] as const) {
      expect(
        slpcBotRefusal({
          caller: caller(role),
          action: { kind: "update", itemId: 7, priority: "P1" },
          item: item({ assigneeAgentId: "bot-own" }),
        }),
      ).toBe(null);
      expect(
        slpcBotRefusal({
          caller: caller(role),
          action: { kind: "assign", itemId: 7, assignee: null },
          item: item({ assigneeAgentId: "bot-own" }),
        }),
      ).toBe(ROLE_REFUSAL);
      expect(
        slpcBotRefusal({
          caller: caller(role),
          action: { kind: "update", itemId: 7, priority: "P1" },
          item: item({ assigneeAgentId: "someone-else" }),
        }),
      ).toBe(ROLE_REFUSAL);
      expect(
        slpcBotRefusal({
          caller: caller(role),
          action: { kind: "assign", itemId: 7, assignee: { agentId: "bot-own" } },
          item: item({ assigneeAgentId: null }),
        }),
      ).toBe(ROLE_REFUSAL);
    }
  });
});

describe("R-SW-09 role matrix: transitions to a state", () => {
  const LEADS_ONLY: readonly SlpcState[] = ["New", "Accepted", "Removed"];
  const OWN_OR_LEAD: readonly SlpcState[] = ["Active", "Resolved", "Blocked"];

  it("R-SW-09 peer and qc may not move an item to New, Accepted or Removed, even their own", () => {
    for (const role of ["peer", "qc"] as const) {
      for (const state of LEADS_ONLY) {
        expect(
          slpcBotRefusal({
            caller: caller(role),
            action: { kind: "transition", itemId: 7, state },
            item: item({ state: "Active", assigneeAgentId: "bot-own" }),
          }),
        ).toBe(ROLE_REFUSAL);
      }
    }
  });

  it("R-SW-09 supervisor and lead may move an item to New, Accepted or Removed", () => {
    for (const role of ["supervisor", "lead"] as const) {
      for (const state of LEADS_ONLY) {
        expect(
          slpcBotRefusal({
            caller: caller(role),
            action: { kind: "transition", itemId: 7, state },
            item: item({ state: "Active", assigneeAgentId: "someone-else" }),
          }),
        ).toBe(null);
      }
    }
  });

  it("R-SW-09 peer and qc may move only their own item to Active, Resolved or Blocked", () => {
    for (const role of ["peer", "qc"] as const) {
      for (const state of OWN_OR_LEAD) {
        expect(
          slpcBotRefusal({
            caller: caller(role),
            action: { kind: "transition", itemId: 7, state },
            item: item({ state: "New", assigneeAgentId: "bot-own" }),
          }),
        ).toBe(null);
        expect(
          slpcBotRefusal({
            caller: caller(role),
            action: { kind: "transition", itemId: 7, state },
            item: item({ state: "New", assigneeAgentId: "someone-else" }),
          }),
        ).toBe(ROLE_REFUSAL);
      }
    }
  });

  it("R-SW-09 supervisor and lead may move any item to Active, Resolved or Blocked", () => {
    for (const role of ["supervisor", "lead"] as const) {
      for (const state of OWN_OR_LEAD) {
        expect(
          slpcBotRefusal({
            caller: caller(role),
            action: { kind: "transition", itemId: 7, state },
            item: item({ state: "New", assigneeAgentId: "someone-else" }),
          }),
        ).toBe(null);
      }
    }
  });

  it("R-SW-09 closing: only the roles written out for each type may move it to Closed", () => {
    const CLOSE_ALLOWED: Record<SlpcType, readonly SlpcRole[]> = {
      Epic: ["supervisor", "lead"],
      Feature: ["supervisor", "lead"],
      "User Story": ["lead"],
      "Technical Story": ["lead"],
      Task: ["lead"],
      Bug: ["lead", "qc"],
      Testcase: ["lead", "qc"],
    };
    for (const type of ALL_TYPES) {
      for (const role of ROLES) {
        const allowed = CLOSE_ALLOWED[type].includes(role);
        expect(
          slpcBotRefusal({
            caller: caller(role),
            action: { kind: "transition", itemId: 7, state: "Closed" },
            item: item({ type, state: "Resolved", assigneeAgentId: "bot-own" }),
          }),
        ).toBe(allowed ? null : ROLE_REFUSAL);
      }
    }
  });

  it("R-SW-09 peer may not close its own Task, and lead closes a Task", () => {
    expect(
      slpcBotRefusal({
        caller: caller("peer"),
        action: { kind: "transition", itemId: 7, state: "Closed" },
        item: item({ type: "Task", state: "Resolved", assigneeAgentId: "bot-own" }),
      }),
    ).toBe(ROLE_REFUSAL);
    expect(
      slpcBotRefusal({
        caller: caller("lead"),
        action: { kind: "transition", itemId: 7, state: "Closed" },
        item: item({ type: "Task", state: "Resolved" }),
      }),
    ).toBe(null);
  });

  it("R-SW-09 qc may close a Bug or a Testcase but not a Task", () => {
    expect(
      slpcBotRefusal({
        caller: caller("qc"),
        action: { kind: "transition", itemId: 7, state: "Closed" },
        item: item({ type: "Bug", state: "Resolved" }),
      }),
    ).toBe(null);
    expect(
      slpcBotRefusal({
        caller: caller("qc"),
        action: { kind: "transition", itemId: 7, state: "Closed" },
        item: item({ type: "Testcase", state: "Resolved" }),
      }),
    ).toBe(null);
    expect(
      slpcBotRefusal({
        caller: caller("qc"),
        action: { kind: "transition", itemId: 7, state: "Closed" },
        item: item({ type: "Task", state: "Resolved", assigneeAgentId: "bot-own" }),
      }),
    ).toBe(ROLE_REFUSAL);
  });
});

describe("R-SW-09 role matrix: interventions", () => {
  const cases: readonly { type: "correction" | "override" | "escalation"; allowed: readonly SlpcRole[] }[] = [
    { type: "correction", allowed: ["supervisor", "chief", "lead", "peer", "qc"] },
    { type: "escalation", allowed: ["supervisor", "chief", "lead", "peer", "qc"] },
    { type: "override", allowed: ["supervisor", "lead"] },
  ];
  for (const { type, allowed } of cases) {
    for (const role of ROLES) {
      it(`R-SW-09 ${role} ${allowed.includes(role) ? "may" : "may not"} record a ${type} intervention`, () => {
        expect(
          slpcBotRefusal({
            caller: caller(role),
            action: { kind: "intervention", itemId: 7, type, source: "agent", description: "Demo" },
            item: item(),
          }),
        ).toBe(allowed.includes(role) ? null : ROLE_REFUSAL);
      });
    }
  }

  it("R-SW-09 no bot may record an approval, whatever its role", () => {
    for (const role of [...ROLES, null] as const) {
      expect(
        slpcBotRefusal({
          caller: caller(role),
          action: { kind: "intervention", itemId: 7, type: "approval", source: "agent", description: "Demo" },
          item: item({ approvedAt: null }),
        }),
      ).toBe("error.slpc.approval");
    }
  });

  it("R-SW-09 a bot may not record any intervention with source human", () => {
    expect(
      slpcBotRefusal({
        caller: caller("supervisor"),
        action: { kind: "intervention", itemId: null, type: "correction", source: "human", description: "Demo" },
        item: null,
      }),
    ).toBe("error.slpc.approval");
  });
});

describe("R-SW-09 no role, no group, no item", () => {
  it("R-SW-09 a caller with no role is refused every write in a group that has roles", () => {
    expect(
      slpcBotRefusal({
        caller: caller(null),
        action: { kind: "update", itemId: 7, priority: "P1" },
        item: item({ assigneeAgentId: "bot-own" }),
      }),
    ).toBe(ROLE_REFUSAL);
    expect(
      slpcBotRefusal({
        caller: caller(null),
        action: { kind: "create", type: "Bug", title: "Demo" },
        item: null,
      }),
    ).toBe(ROLE_REFUSAL);
  });

  it("R-SW-09 a group without any role gives no role check, only the approval rule", () => {
    expect(
      slpcBotRefusal({
        caller: caller(null, false),
        action: { kind: "create", type: "Epic", title: "Demo" },
        item: null,
      }),
    ).toBe(null);
    expect(
      slpcBotRefusal({
        caller: caller(null, false),
        action: { kind: "transition", itemId: 7, state: "Active" },
        item: item({ approvedAt: null }),
      }),
    ).toBe("error.slpc.notApproved");
  });

  it("R-SW-09 an item outside any group has no approval or lock rule, and a bot with no group may act", () => {
    expect(
      slpcBotRefusal({
        caller: caller("peer", false),
        action: { kind: "transition", itemId: 7, state: "Active" },
        item: item({ channelId: null, approvedAt: null }),
      }),
    ).toBe(null);
    expect(
      slpcBotRefusal({
        caller: caller(null, false),
        action: { kind: "update", itemId: 7, title: "Changed" },
        item: item({ channelId: null, goal: true }),
      }),
    ).toBe(null);
  });
});

describe("R-SW-09 approval and locks on an item in a group", () => {
  it("R-SW-09 no bot may start a Task or a Bug in a group before a person approved it, with or without roles", () => {
    for (const type of ["Task", "Bug", "User Story"] as const) {
      for (const groupHasRoles of [true, false]) {
        expect(
          slpcBotRefusal({
            caller: caller("supervisor", groupHasRoles),
            action: { kind: "transition", itemId: 7, state: "Active" },
            item: item({ type, approvedAt: null, approvedBy: null }),
          }),
        ).toBe("error.slpc.notApproved");
      }
    }
  });

  it("R-SW-09 an approved item in a group may be started by a role that allows it", () => {
    expect(
      slpcBotRefusal({
        caller: caller("peer"),
        action: { kind: "transition", itemId: 7, state: "Active" },
        item: item({ approvedAt: "2026-12-23T01:00:00.000Z" }),
      }),
    ).toBe(null);
  });

  it("R-SW-09 an item of a goal may not be edited by a bot in its content or assignee", () => {
    expect(
      slpcBotRefusal({
        caller: caller("lead"),
        action: { kind: "update", itemId: 7, title: "Changed" },
        item: item({ goal: true, type: "Feature" }),
      }),
    ).toBe("error.slpc.locked");
    expect(
      slpcBotRefusal({
        caller: caller("lead"),
        action: { kind: "assign", itemId: 7, assignee: { agentId: "bot-x" } },
        item: item({ goal: true, type: "Feature", assigneeAgentId: null }),
      }),
    ).toBe("error.slpc.locked");
  });

  it("R-SW-09 a child with a root task may not change its content while it is Active, Blocked or Resolved", () => {
    for (const state of ["Active", "Blocked", "Resolved"] as const) {
      expect(
        slpcBotRefusal({
          caller: caller("lead"),
          action: { kind: "update", itemId: 7, description: "Changed" },
          item: item({ rootTaskId: "task-root", state }),
        }),
      ).toBe("error.slpc.locked");
    }
    expect(
      slpcBotRefusal({
        caller: caller("lead"),
        action: { kind: "update", itemId: 7, description: "Changed" },
        item: item({ rootTaskId: "task-root", state: "New" }),
      }),
    ).toBe(null);
  });

  it("R-SW-09 an update that repeats the current content is not a content edit", () => {
    expect(
      slpcBotRefusal({
        caller: caller("lead"),
        action: { kind: "update", itemId: 7, title: "Demo task" },
        item: item({ goal: true }),
      }),
    ).toBe(null);
  });

  it("R-SW-09 a priority change is not a content edit and is not locked", () => {
    expect(
      slpcBotRefusal({
        caller: caller("lead"),
        action: { kind: "update", itemId: 7, priority: "P0" },
        item: item({ goal: true }),
      }),
    ).toBe(null);
  });
});

describe("R-FLOW-01 a bot records a verdict only as QC and not on its own item", () => {
  const verdict = { kind: "verdict" as const, itemId: 7, result: "pass" as const, evidence: "R-A-01 PASS" };

  it("R-FLOW-01 a QC bot that is not the assignee may record a verdict", () => {
    expect(
      slpcBotRefusal({
        caller: caller("qc"),
        action: verdict,
        item: item({ state: "Resolved", assigneeAgentId: "bot-other" }),
      }),
    ).toBeNull();
  });

  it("R-FLOW-01 a bot that is not QC may not record a verdict, also in a group without roles", () => {
    for (const role of ["supervisor", "lead", "peer", null] as const) {
      expect(slpcBotRefusal({ caller: caller(role, false), action: verdict, item: item({ state: "Resolved" }) })).toBe(
        ROLE_REFUSAL,
      );
    }
  });

  it("R-FLOW-01 the assignee of the item may not record a verdict on it", () => {
    expect(
      slpcBotRefusal({
        caller: caller("qc"),
        action: verdict,
        item: item({ state: "Resolved", assigneeAgentId: "bot-own" }),
      }),
    ).toBe(ROLE_REFUSAL);
  });
});

describe("R-FLOW-07 a bot closes an item only after QC passed it", () => {
  const close = { kind: "transition" as const, itemId: 7, state: "Closed" as const };

  it("R-FLOW-07 a bot lead cannot close when a QC member other than the assignee has not passed the round", () => {
    expect(
      slpcBotRefusal({
        caller: caller("lead"),
        action: close,
        item: item({ state: "Resolved" }),
        closeGate: { qcMember: true, passed: false },
      }),
    ).toBe("error.slpc.notVerified");
  });

  it("R-FLOW-07 a bot lead can close once the round has a pass", () => {
    expect(
      slpcBotRefusal({
        caller: caller("lead"),
        action: close,
        item: item({ state: "Resolved" }),
        closeGate: { qcMember: true, passed: true },
      }),
    ).toBeNull();
  });

  it("R-FLOW-07 without a QC member other than the assignee the close does not wait for a pass", () => {
    expect(
      slpcBotRefusal({
        caller: caller("lead"),
        action: close,
        item: item({ state: "Resolved" }),
        closeGate: { qcMember: false, passed: false },
      }),
    ).toBeNull();
  });
});
