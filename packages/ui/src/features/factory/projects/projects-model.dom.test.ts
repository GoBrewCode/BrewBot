import type { ProjectOverview } from "@brewbot/contracts/ipc";
import { describe, expect, it } from "vitest";
import { sumOf, workingCountOf } from "./projects-model";

function overview(agents: ProjectOverview["agents"], doneToday: number | null): ProjectOverview {
  return {
    channelId: "c",
    agentIds: [],
    leadAgentId: null,
    running: 0,
    needsYou: 0,
    agents,
    needs: [],
    planItems: [],
    planTotal: 0,
    doing: null,
    commitsToday: null,
    doneToday,
    criteria: null,
  };
}

describe("factory totals", () => {
  it("counts distinct agents that run, across projects", () => {
    const rows = [
      overview([{ agentId: "chief", running: 1, needsYou: 0 }], null),
      overview(
        [
          { agentId: "chief", running: 2, needsYou: 0 },
          { agentId: "research", running: 0, needsYou: 1 },
        ],
        null,
      ),
    ];
    expect(workingCountOf(rows)).toBe(1);
  });

  it("sums counts and shows -- (null) only when every project is null", () => {
    expect(sumOf([2, null, 3])).toBe(5);
    expect(sumOf([null])).toBeNull();
    expect(sumOf([])).toBeNull();
  });
});
