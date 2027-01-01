import type { SlpcListItem } from "@brewbot/contracts/ipc";
import { describe, expect, it } from "vitest";
import {
  busyBots,
  concurrentLimit,
  createdFinishedSeries,
  EMPTY_RUNS_FILTER,
  filterRuns,
  RUN_STATE_KEY,
  RUN_STATES,
  type RunState,
  runOf,
} from "./slpc-metrics";

function item(patch: Partial<SlpcListItem> & Pick<SlpcListItem, "id" | "state">): SlpcListItem {
  return {
    type: "Task",
    title: `Task ${patch.id}`,
    description: "",
    acceptanceCriteria: "",
    priority: "P2",
    severity: null,
    parentId: null,
    assigneeAgentId: null,
    assigneeLabel: null,
    worktreePath: null,
    worktreeBranch: null,
    specPath: null,
    channelId: "group-a",
    rootTaskId: null,
    approvedAt: "2026-12-02T00:00:00.000Z",
    approvedBy: "you",
    goal: false,
    taskOutcome: null,
    qcTaskId: null,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-02T00:00:00.000Z",
    childTotal: 0,
    childDone: 0,
    allowedNextStates: [],
    ...patch,
  };
}

const nameOf = (agentId: string) => (agentId === "agent-2" ? "Peer bot" : null);

describe("R-MET-01 concurrent bots from live SLPC data", () => {
  it("counts only bots whose item is Active right now", () => {
    const items = [
      item({ id: 1, state: "Active", assigneeAgentId: "agent-2" }),
      item({ id: 2, state: "Resolved", assigneeAgentId: "agent-3" }),
      item({ id: 3, state: "New", assigneeAgentId: "agent-4" }),
    ];
    const agents = [
      { id: "agent-2", name: "Peer bot" },
      { id: "agent-3", name: "QC bot" },
      { id: "agent-4", name: "Idle bot" },
    ];
    expect(busyBots(items, agents).map((bot) => bot.id)).toEqual(["agent-2"]);
    expect(busyBots([], agents)).toEqual([]);
  });
});

describe("R-MET-02 created/finished series", () => {
  it("buckets created and finished per UTC day over the fixed window", () => {
    const today = new Date();
    const dayIso = (offset: number) =>
      new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - offset))
        .toISOString()
        .slice(0, 10);
    const items = [
      item({ id: 1, state: "Active", createdAt: `${dayIso(1)}T10:00:00.000Z` }),
      item({
        id: 2,
        state: "Closed",
        createdAt: `${dayIso(1)}T09:00:00.000Z`,
        updatedAt: `${dayIso(2)}T08:00:00.000Z`,
      }),
    ];
    const rows = createdFinishedSeries(items, 3);
    expect(rows).toHaveLength(3);
    expect(rows[2]?.day).toBe(new Date().toISOString().slice(0, 10));
    const created = rows.filter((row) => row.created === 2);
    expect(created).toHaveLength(1);
    const finished = rows.filter((row) => row.finished === 1);
    expect(finished).toHaveLength(1);
  });
});

describe("R-MET-03 runs table and its filters", () => {
  const items = [
    item({ id: 1, state: "Active", assigneeAgentId: "agent-2", createdAt: "2026-12-01T10:00:00.000Z" }),
    item({ id: 2, state: "Closed", assigneeAgentId: "agent-3" }),
    item({ id: 3, state: "New", approvedAt: null, assigneeAgentId: "agent-4" }),
    item({ id: 4, state: "Active", taskOutcome: "failed", assigneeAgentId: "agent-2" }),
  ];
  const runs = items.map((entry) => runOf(entry, nameOf));

  it("maps each SLPC state to one run state", () => {
    expect(runs.map((run) => run.state)).toEqual<RunState[]>(["running", "done", "queued", "failed"]);
    expect(runs[0]?.startedAt).toBe("2026-12-02T00:00:00.000Z");
    expect(runs[0]?.finishedAt).toBeNull();
    expect(runs[1]?.finishedAt).toBe("2026-12-02T00:00:00.000Z");
    expect(runs[0]?.botName).toBe("Peer bot");
    expect(runs[2]?.botId).toBe("agent-4");
  });

  it("filters by bot, state and start time, combining them", () => {
    expect(filterRuns(runs, { ...EMPTY_RUNS_FILTER, botId: "agent-2" }).map((run) => run.itemId)).toEqual([1, 4]);
    expect(filterRuns(runs, { ...EMPTY_RUNS_FILTER, state: "failed" }).map((run) => run.itemId)).toEqual([4]);
    expect(filterRuns(runs, { ...EMPTY_RUNS_FILTER, since: "2026-12-03" }).map((run) => run.itemId)).toEqual([]);
    expect(
      filterRuns(runs, { ...EMPTY_RUNS_FILTER, botId: "agent-2", state: "running" }).map((run) => run.itemId),
    ).toEqual([1]);
    expect(filterRuns(runs, EMPTY_RUNS_FILTER)).toHaveLength(4);
  });

  it("keys every run state for i18n", () => {
    for (const state of RUN_STATES) {
      expect(RUN_STATE_KEY[state]).toMatch(/^slpcBoard\.metrics\.state\./);
    }
  });
});

describe("R-MET-04 no status grid", () => {
  it("keeps the run model to per-item rows: a run row has no cell or grid field", () => {
    const row = runOf(item({ id: 9, state: "Active" }), nameOf);
    expect(Object.keys(row).filter((name) => /grid|cell/i.test(name))).toEqual([]);
  });
});

describe("R-MET-05 concurrent run limit from the task snapshots", () => {
  it("adds up each bot's own task limit and skips bots without a snapshot", () => {
    expect(
      concurrentLimit({
        "agent-2": { agentId: "agent-2", limit: 3, tasks: [] },
        "agent-3": { agentId: "agent-3", limit: 2, tasks: [] },
        "agent-4": undefined,
      }),
    ).toBe(5);
    expect(concurrentLimit({})).toBe(0);
  });
});
