import type { SlpcListItem } from "@brewbot/contracts/ipc";
import { cleanup, render, within } from "@solidjs/testing-library";
import { createComponent } from "@solidjs/web";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SlpcFactoryMetrics, type SlpcFactoryMetricsProps } from "./SlpcFactoryMetrics";

// The chart library writes to a store from an ownerless scope, which the dev guard rejects in
// tests; the pure chart model has its own coverage in slpc-metrics.dom.test.ts.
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

afterEach(() => cleanup());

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

const AGENTS = [
  { id: "agent-2", name: "Peer bot", avatarSeed: "seed-2", avatarHue: null, avatarColor: null, avatarUrl: null },
  { id: "agent-3", name: "QC bot", avatarSeed: "seed-3", avatarHue: null, avatarColor: null, avatarUrl: null },
];

function props(patch: Partial<SlpcFactoryMetricsProps> = {}): SlpcFactoryMetricsProps {
  return {
    items: [
      item({ id: 1, state: "Active", assigneeAgentId: "agent-2" }),
      item({ id: 2, state: "Closed", assigneeAgentId: "agent-3" }),
    ],
    agents: AGENTS,
    botSnapshots: {},
    ...patch,
  };
}

describe("R-MET-01 concurrent bots readout", () => {
  it("shows the count of bots with a running item and lists them in the readout", () => {
    const { container } = render(() => createComponent(SlpcFactoryMetrics, { ...props() }));
    const scope = within(container);
    expect(scope.getByText("Bots working right now")).not.toBeNull();
    const readout = scope.getByText("Bots working right now").closest("section");
    expect(readout?.textContent).toContain("Peer bot");
  });
});

describe("R-MET-02 created/finished chart", () => {
  it("renders the chart with an accessible label from i18n", () => {
    const { container } = render(() => createComponent(SlpcFactoryMetrics, { ...props() }));
    const scope = within(container);
    expect(scope.getAllByText("Created / finished per day, last 14 days").length).toBeGreaterThan(0);
  });
});

describe("R-MET-03 runs table", () => {
  it("lists one row per item with bot and state", () => {
    const { container } = render(() => createComponent(SlpcFactoryMetrics, { ...props() }));
    const scope = within(container);
    expect(scope.getAllByText("Task 1").length).toBeGreaterThan(0);
    expect(scope.getAllByText("Task 2").length).toBeGreaterThan(0);
    expect(scope.getAllByText("Running").length).toBeGreaterThan(0);
    expect(scope.getAllByText("Done").length).toBeGreaterThan(0);
  });

  it("renders only the rows that match the given items", () => {
    const { container } = render(() =>
      createComponent(SlpcFactoryMetrics, {
        ...props({ items: [item({ id: 2, state: "Closed", assigneeAgentId: "agent-3" })] }),
      }),
    );
    const scope = within(container);
    expect(scope.queryByText("Task 1")).toBeNull();
    expect(scope.getByText("Task 2")).not.toBeNull();
  });
});

describe("R-MET-05 concurrent run limit", () => {
  it("shows how many threads the factory's bots can run at the same time", () => {
    const botSnapshots = {
      "agent-2": { agentId: "agent-2", limit: 3, tasks: [] },
      "agent-3": { agentId: "agent-3", limit: 2, tasks: [] },
    };
    const { container } = render(() => createComponent(SlpcFactoryMetrics, { ...props({ botSnapshots }) }));
    expect(within(container).getByText("Up to 5 threads can run at the same time")).not.toBeNull();
  });

  it("hides the limit line while no bot has limit data", () => {
    const { container } = render(() => createComponent(SlpcFactoryMetrics, { ...props() }));
    expect(within(container).queryByText(/at the same time/)).toBeNull();
  });
});
