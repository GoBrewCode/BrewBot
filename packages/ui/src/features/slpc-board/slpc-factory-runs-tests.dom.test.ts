import type { SlpcListItem } from "@brewbot/contracts/ipc";
import { cleanup, fireEvent, render, screen, within } from "@solidjs/testing-library";
import { createComponent } from "@solidjs/web";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SlpcFactoryMetrics, type SlpcFactoryMetricsProps } from "./SlpcFactoryMetrics";
import type { SlpcBoardAgent } from "./slpc-board-model";

// Same chart stub as slpc-factory-metrics.dom.test.ts: the chart library writes to a store from an
// ownerless scope, which the dev guard rejects in tests. These tests cover the runs table only.
vi.mock("../../chart", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../chart")>();
  return {
    ...actual,
    ChartContainer: (props: { children: unknown; label: string }) => props.children,
    AreaChart: (props: { children: unknown }) => props.children,
    Area: () => null,
    CartesianGrid: () => null,
    XAxis: () => null,
    YAxis: () => null,
    ChartTooltip: () => null,
    ChartTooltipContent: () => null,
  };
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const NOW = "2027-01-10T12:00:00.000Z";
const RECENT = "2027-01-09T08:00:00.000Z";
const OLD = "2026-12-01T08:00:00.000Z";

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
    approvedAt: RECENT,
    approvedBy: "you",
    goal: false,
    taskOutcome: null,
    qcTaskId: null,
    createdAt: RECENT,
    updatedAt: RECENT,
    childTotal: 0,
    childDone: 0,
    allowedNextStates: [],
    ...patch,
  };
}

const AGENTS: readonly SlpcBoardAgent[] = [
  { id: "agent-1", name: "Lead bot", avatarSeed: "seed-1", avatarHue: null, avatarColor: null, avatarUrl: null },
  { id: "agent-2", name: "Peer bot", avatarSeed: "seed-2", avatarHue: null, avatarColor: null, avatarUrl: null },
  { id: "agent-3", name: "QC bot", avatarSeed: "seed-3", avatarHue: null, avatarColor: null, avatarUrl: null },
];

/** One run per state, across bots and start days, so each filter drops a known set. */
const ITEMS: readonly SlpcListItem[] = [
  item({ id: 1, state: "Active", assigneeAgentId: "agent-2" }),
  item({ id: 2, state: "Active", assigneeAgentId: "agent-3" }),
  item({ id: 3, state: "Closed", assigneeAgentId: "agent-2", approvedAt: OLD, createdAt: OLD }),
  item({ id: 4, state: "New", approvedAt: null, assigneeAgentId: "agent-3" }),
  item({ id: 5, state: "Resolved", taskOutcome: "failed", assigneeAgentId: "agent-2" }),
];

function props(patch: Partial<SlpcFactoryMetricsProps> = {}): SlpcFactoryMetricsProps {
  return { items: ITEMS, agents: AGENTS, botSnapshots: {}, ...patch };
}

function shownIds(): number[] {
  const table = screen.getByRole("table");
  return within(table)
    .queryAllByRole("row")
    .slice(1)
    .map((row) => Number(/#(\d+)/.exec(row.textContent ?? "")?.[1]));
}

// Solid 2 applies signal writes on the next flush; wait one tick before reading the table.
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function readoutSection(): HTMLElement {
  const section = screen.getByText("Bots working right now").closest("section");
  if (section === null) throw new Error("readout section not found");
  return section;
}

async function pick(name: string, value: string) {
  fireEvent.change(screen.getByRole("combobox", { name }), { target: { value } });
  await flush();
}

describe("R-TST-03 R-MET runs table filters", () => {
  it("R-MET-04 lists every run when no filter is set", () => {
    render(() => createComponent(SlpcFactoryMetrics, props()));
    expect(shownIds()).toEqual([1, 2, 3, 4, 5]);
    expect(screen.queryByRole("button", { name: "Clear filters" })).toBeNull();
  });

  it("R-MET-04 filters by bot", async () => {
    render(() => createComponent(SlpcFactoryMetrics, props()));
    await pick("Bot", "agent-3");
    expect(shownIds()).toEqual([2, 4]);
  });

  it("R-MET-04 filters by each run state", async () => {
    render(() => createComponent(SlpcFactoryMetrics, props()));
    const byState: Record<string, number[]> = {
      running: [1, 2],
      queued: [4],
      done: [3],
      failed: [5],
    };
    for (const [state, ids] of Object.entries(byState)) {
      await pick("State", state);
      expect(shownIds(), state).toEqual(ids);
    }
  });

  it("R-MET-04 filters by start time and drops runs started before the window", async () => {
    vi.useFakeTimers({ now: new Date(NOW), toFake: ["Date"] });
    render(() => createComponent(SlpcFactoryMetrics, props()));
    await pick("From", "7");
    expect(shownIds()).toEqual([1, 2, 4, 5]);
  });

  it("R-MET-04 keeps a run started on the first day of the window and drops one started just before it", async () => {
    // NOW is 2027-01-10, so "From 7 days" starts at 2027-01-04. The run that starts exactly on that
    // day string must stay; a strict comparison (>) would drop it.
    vi.useFakeTimers({ now: new Date(NOW), toFake: ["Date"] });
    render(() =>
      createComponent(
        SlpcFactoryMetrics,
        props({
          items: [
            item({ id: 6, state: "Active", assigneeAgentId: "agent-2", approvedAt: "2027-01-04", createdAt: OLD }),
            item({
              id: 7,
              state: "Active",
              assigneeAgentId: "agent-2",
              approvedAt: "2027-01-03T23:59:59.999Z",
              createdAt: OLD,
            }),
          ],
        }),
      ),
    );
    await pick("From", "7");
    expect(shownIds()).toEqual([6]);
  });

  it("R-MET-04 combines bot and state and shows the empty message when nothing matches", async () => {
    render(() => createComponent(SlpcFactoryMetrics, props()));
    await pick("Bot", "agent-2");
    await pick("State", "running");
    expect(shownIds()).toEqual([1]);
    await pick("State", "queued");
    expect(shownIds()).toEqual([]);
    expect(screen.getByText("No runs match the filters.")).not.toBeNull();
  });

  it("R-MET-04 clear resets every filter", async () => {
    render(() => createComponent(SlpcFactoryMetrics, props()));
    await pick("Bot", "agent-2");
    await pick("State", "done");
    expect(shownIds()).toEqual([3]);
    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    await flush();
    expect(shownIds()).toEqual([1, 2, 3, 4, 5]);
    expect(screen.queryByRole("button", { name: "Clear filters" })).toBeNull();
  });
});

describe("R-TST-03 R-MET concurrent bots", () => {
  it("R-MET-01 counts each bot with an Active item once, out of all bots", () => {
    render(() =>
      createComponent(
        SlpcFactoryMetrics,
        props({
          items: [...ITEMS, item({ id: 6, state: "Active", assigneeAgentId: "agent-2" })],
        }),
      ),
    );
    const readout = readoutSection();
    expect(readout.textContent).toContain("2 of 3 bots");
    const names = within(readout)
      .getAllByRole("listitem")
      .map((li) => li.textContent);
    expect(names).toEqual(["Peer bot", "QC bot"]);
  });

  it("R-MET-01 shows zero and no bot list when nothing is Active", () => {
    render(() =>
      createComponent(SlpcFactoryMetrics, props({ items: ITEMS.filter((entry) => entry.state !== "Active") })),
    );
    const readout = readoutSection();
    expect(readout.textContent).toContain("0 of 3 bots");
    expect(within(readout).queryAllByRole("listitem")).toEqual([]);
  });
});
