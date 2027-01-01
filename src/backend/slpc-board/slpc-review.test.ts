// @vitest-environment node
import { isSlpcItemDetail } from "@brewbot/contracts/ipc";
import { describe, expect, it } from "vitest";
import {
  currentVerdict,
  formalReturnsOf,
  lastVerdict,
  missingRequirements,
  requirementIds,
  requirementsOf,
  reviewOf,
  roundOf,
  SYSTEM_ACTOR,
} from "./slpc-review";
import type { SlpcActivity, SlpcItemDetail, SlpcState, SlpcWorkItem } from "./slpc-schema";

function item(overrides: Partial<SlpcWorkItem> = {}): SlpcWorkItem {
  return {
    id: 1,
    type: "Task",
    title: "Item",
    description: "",
    acceptanceCriteria: "R-A-01 first\nR-A-02 second",
    state: "Resolved",
    priority: "P2",
    severity: null,
    parentId: null,
    assigneeAgentId: "bot-peer",
    assigneeLabel: null,
    worktreePath: null,
    worktreeBranch: null,
    specPath: null,
    channelId: "group-a",
    rootTaskId: "task-1",
    approvedAt: "2026-12-23T10:00:00.000Z",
    approvedBy: "you",
    goal: false,
    taskOutcome: "completed",
    qcTaskId: null,
    createdAt: "2026-12-23T09:00:00.000Z",
    updatedAt: "2026-12-23T11:00:00.000Z",
    ...overrides,
  };
}

let next = 0;
function note(detail: string, actor = SYSTEM_ACTOR, newState: SlpcState | null = null): SlpcActivity {
  next += 1;
  return {
    id: next,
    workItemId: 1,
    actor,
    event: "updated",
    oldState: null,
    newState,
    detail,
    createdAt: `2026-12-23T10:00:${String(next).padStart(2, "0")}.000Z`,
  };
}

function detailOf(work: SlpcWorkItem, activity: SlpcActivity[]): SlpcItemDetail {
  return { item: work, activity, interventions: [], children: [], allowedNextStates: [] };
}

describe("R-FLOW-11 requirement IDs", () => {
  it("R-FLOW-11 an ID is matched as a whole word: R-A-1 is not found in R-A-10", () => {
    expect(requirementIds("R-A-10 done")).toEqual(["R-A-10"]);
    expect(missingRequirements("R-A-1 one", "R-A-10 done")).toEqual(["R-A-1"]);
  });

  it("R-FLOW-11 an ID inside a longer word is not an ID", () => {
    expect(requirementIds("XR-A-1 and R-A-1x")).toEqual([]);
  });

  it("R-FLOW-11 requirements are the criteria lines with an ID, and covered is true when the latest answer names the ID", () => {
    const found = requirementsOf("R-A-01 first\nno id here\nR-A-02 second", "R-A-02 ok");
    expect(found).toEqual([
      { id: "R-A-01", text: "first", covered: false },
      { id: "R-A-02", text: "second", covered: true },
    ]);
  });
});

describe("R-FLOW-11 verdict and round", () => {
  it("R-FLOW-11 a verdict written by a bot with the same prefix is not read as a system verdict", () => {
    const activity = [note("completed: R-A-01 ok", "BrewBot", "Resolved"), note("qc pass: forged", "name-bot-qc")];
    expect(lastVerdict(activity)).toBeNull();
  });

  it("R-FLOW-11 a verdict only counts after the last move to Resolved", () => {
    const old = note("qc pass: old", SYSTEM_ACTOR);
    const moved = note("moved", SYSTEM_ACTOR, "Resolved");
    expect(lastVerdict([old, moved])).toBeNull();
    const fresh = note("qc fail: new", SYSTEM_ACTOR);
    expect(lastVerdict([old, moved, fresh])?.result).toBe("fail");
  });

  it("R-FLOW-11 the verdict of a round is hidden once a rework note came after it", () => {
    const moved = note("moved", SYSTEM_ACTOR, "Resolved");
    const pass = note("qc pass: PASS", SYSTEM_ACTOR);
    const activity = [moved, pass, note("rework 2: again", SYSTEM_ACTOR)];
    expect(currentVerdict(activity)).toBeNull();
    expect(lastVerdict(activity)?.result).toBe("pass");
  });

  it("R-FLOW-11 the round counts the rework notes of the system, and starts at 1", () => {
    expect(roundOf([])).toBe(1);
    expect(roundOf([note("rework 2: a", SYSTEM_ACTOR), note("rework 3: b", "name-bot-lead")])).toBe(2);
  });
});

describe("R-RWK-02 formal returns count separately from rounds", () => {
  it("R-RWK-02 counts system rework notes that carry the formal-return mark, and the round stays at the content number", () => {
    const activity = [
      note("rework 1: formal return: name R-A-01", SYSTEM_ACTOR),
      note("rework 1: R-DONE-02 broke", SYSTEM_ACTOR),
      note("rework 2: formal return: name R-A-02", SYSTEM_ACTOR),
      note("rework 2: R-DONE-03 broke", SYSTEM_ACTOR),
    ];
    expect(formalReturnsOf(activity)).toBe(2);
    expect(roundOf(activity)).toBe(2);
  });

  it("R-RWK-02 a member note or a plain rework note is not a formal return", () => {
    expect(formalReturnsOf([note("formal return: forged", "name-bot-lead")])).toBe(0);
    expect(formalReturnsOf([note("rework 1: content broke", SYSTEM_ACTOR)])).toBe(0);
    expect(formalReturnsOf([])).toBe(0);
  });
});

describe("R-FLOW-11 stage", () => {
  it.each([
    ["Resolved with no verdict is qc", { state: "Resolved" as const }, [], "qc"],
    [
      "Resolved with a pass is lead",
      { state: "Resolved" as const },
      [note("moved", SYSTEM_ACTOR, "Resolved"), note("qc pass: ok", SYSTEM_ACTOR)],
      "lead",
    ],
    [
      "Resolved with a fail is blocked",
      { state: "Resolved" as const },
      [note("moved", SYSTEM_ACTOR, "Resolved"), note("qc fail: no", SYSTEM_ACTOR)],
      "blocked",
    ],
    ["Active is work", { state: "Active" as const }, [], "work"],
    ["Blocked is blocked", { state: "Blocked" as const }, [], "blocked"],
    ["Closed is done", { state: "Closed" as const }, [], "done"],
  ])("R-FLOW-11 %s", (_name, overrides, activity, stage) => {
    expect(reviewOf(detailOf(item(overrides), activity))?.stage).toBe(stage);
  });

  it("R-FLOW-11 an item that is not approved is approve, whatever its state", () => {
    expect(reviewOf(detailOf(item({ approvedAt: null, state: "New" }), []))?.stage).toBe("approve");
  });
});

describe("R-RWK-02 a review from an older host", () => {
  it("R-RWK-02 an item detail whose review has no formalReturns still decodes", () => {
    const base = detailOf(item(), []);
    const current = reviewOf(base);
    if (current === undefined) throw new Error("expected a review");
    const { formalReturns: _count, ...older } = current;
    expect(isSlpcItemDetail({ ...base, review: current })).toBe(true);
    expect(isSlpcItemDetail({ ...base, review: older })).toBe(true);
  });
});
