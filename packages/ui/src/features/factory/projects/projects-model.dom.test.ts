import type { ProjectOverview } from "@brewbot/contracts/ipc";
import { describe, expect, it } from "vitest";
import { doneTodayOf, workingCountOf } from "./projects-model";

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

describe("factory footer counts", () => {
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

  it("sums doneToday and shows -- (null) only when every project is null", () => {
    expect(doneTodayOf([overview([], 2), overview([], null), overview([], 3)])).toBe(5);
    expect(doneTodayOf([overview([], null)])).toBeNull();
    expect(doneTodayOf([])).toBeNull();
  });
});
