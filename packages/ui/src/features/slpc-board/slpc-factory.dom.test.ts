import type { SlpcActivity, SlpcChannelRole, SlpcItemDetail, SlpcListItem } from "@brewbot/contracts/ipc";
import { cleanup, fireEvent, render, screen, within } from "@solidjs/testing-library";
import { createComponent } from "@solidjs/web";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SlpcFactory, type SlpcFactoryProps } from "./SlpcFactory";
import type { SlpcBoardAgent } from "./slpc-board-model";
import { factoryColumnOf } from "./slpc-factory";

afterEach(() => cleanup());

const NOW = Date.parse("2026-12-02T01:00:00.000Z");

function item(patch: Partial<SlpcListItem> & Pick<SlpcListItem, "id" | "state">): SlpcListItem {
  return {
    type: "Task",
    title: `Task ${patch.id}`,
    description: "",
    acceptanceCriteria: "",
    priority: "P2",
    severity: null,
    parentId: null,
    assigneeAgentId: "agent-2",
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

function activity(patch: Partial<SlpcActivity> & Pick<SlpcActivity, "id" | "workItemId" | "createdAt">): SlpcActivity {
  return { actor: "BrewBot", event: "updated", oldState: null, newState: null, detail: "", ...patch };
}

function detail(base: SlpcListItem, patch: Partial<SlpcItemDetail> = {}): SlpcItemDetail {
  return { item: base, activity: [], interventions: [], children: [], allowedNextStates: [], ...patch };
}

const AGENTS: readonly SlpcBoardAgent[] = [
  { id: "agent-1", name: "Lead bot", avatarSeed: "seed-1", avatarHue: null, avatarColor: null, avatarUrl: null },
  { id: "agent-2", name: "Peer bot", avatarSeed: "seed-2", avatarHue: null, avatarColor: null, avatarUrl: null },
  { id: "agent-3", name: "Loose bot", avatarSeed: "seed-3", avatarHue: null, avatarColor: null, avatarUrl: null },
];

const ROLES: readonly SlpcChannelRole[] = [
  { agentId: "agent-1", role: "lead" },
  { agentId: "agent-2", role: "peer" },
];

function props(patch: Partial<SlpcFactoryProps> = {}): SlpcFactoryProps {
  return {
    title: "Factory A",
    goal: "Ship the factory",
    rules: ["Only you approve items", "One worktree per item"],
    items: [item({ id: 1, state: "New", approvedAt: null }), item({ id: 2, state: "Active" })],
    agents: AGENTS,
    roles: ROLES,
    now: NOW,
    onSelectItem: vi.fn(),
    onApproveAll: vi.fn(),
    onOpenBot: vi.fn(),
    ...patch,
  };
}

function columnOf(label: string): HTMLElement {
  const header = screen.getAllByText(label).find((node) => node.closest(".slpc-column-header") !== null);
  const column = header?.closest("section");
  if (!(column instanceof HTMLElement)) throw new Error(`No column ${label}`);
  return column;
}

describe("R-FAC-01 five columns map the SLPC states", () => {
  const items = [
    item({ id: 1, state: "New" }),
    item({ id: 2, state: "Accepted" }),
    item({ id: 3, state: "Active", assigneeAgentId: "agent-1" }),
    item({ id: 4, state: "Resolved", taskOutcome: "completed" }),
    item({ id: 5, state: "New", approvedAt: null }),
    item({ id: 6, state: "Blocked" }),
    item({ id: 7, state: "Active", assigneeAgentId: "agent-2" }),
    item({ id: 8, state: "Active", taskOutcome: "failed", assigneeAgentId: "agent-1" }),
    item({ id: 9, state: "Closed" }),
    item({ id: 10, state: "Removed" }),
  ];
  const botStatuses = { "agent-1": "working", "agent-2": "waiting" } as const;

  it("R-FAC-01 puts each item in its column and hides Removed", () => {
    render(() => createComponent(SlpcFactory, props({ items, botStatuses })));
    const ids = (label: string) =>
      within(columnOf(label))
        .queryAllByText(/^#\d+$/)
        .map((node) => node.textContent);
    expect(ids("To do")).toEqual(["#1", "#2"]);
    expect(ids("Doing")).toEqual(["#3"]);
    expect(ids("Checking")).toEqual(["#4"]);
    expect(ids("Needs you")).toEqual(["#5", "#6", "#7", "#8"]);
    expect(ids("Done")).toEqual(["#9"]);
    expect(screen.queryByText("#10")).toBeNull();
  });

  it("R-FAC-01 moves an active item to Needs you only while its bot waits for an answer", () => {
    const active = item({ id: 11, state: "Active" });
    expect(factoryColumnOf(active, { "agent-2": "working" })).toBe("doing");
    expect(factoryColumnOf(active, { "agent-2": "waiting" })).toBe("needsYou");
    expect(factoryColumnOf(item({ id: 12, state: "Resolved", taskOutcome: "completed" }))).toBe("checking");
  });

  it("R-FAC-01 approve-all sends only through the app flow and hides when nothing waits", () => {
    const onApproveAll = vi.fn();
    render(() => createComponent(SlpcFactory, props({ onApproveAll })));
    fireEvent.click(screen.getByText("Approve all (1)"));
    expect(onApproveAll).toHaveBeenCalledTimes(1);
    cleanup();
    render(() => createComponent(SlpcFactory, props({ items: [item({ id: 9, state: "Closed" })] })));
    expect(screen.queryByText(/Approve all/)).toBeNull();
    expect(screen.getByText("Nothing waits for your approval.")).not.toBeNull();
  });
});

describe("R-FAC-02 card facts", () => {
  it("R-FAC-02 shows title, id, bot, step, running time, round, tokens and progress", () => {
    const base = item({ id: 7, state: "Active", title: "Build the board" });
    const details = new Map([
      [
        7,
        detail(base, {
          review: {
            stage: "work",
            round: 2,
            maxRounds: 3,
            formalReturns: 0,
            verdict: null,
            requirements: [
              { id: "R-A-01", text: "", covered: true },
              { id: "R-A-02", text: "", covered: false },
            ],
          },
          usage: { tokens: 12_000, costUsd: null },
          activity: [
            activity({
              id: 1,
              workItemId: 7,
              event: "state_changed",
              oldState: "Blocked",
              newState: "Active",
              createdAt: "2026-12-02T00:30:00.000Z",
            }),
          ],
        }),
      ],
    ]);
    render(() => createComponent(SlpcFactory, props({ items: [base], details })));
    const card = screen.getByText("#7").closest("button");
    expect(card).not.toBeNull();
    const text = card?.textContent ?? "";
    expect(text).toContain("Build the board");
    expect(text).toContain("Peer bot");
    expect(text).toContain("Step: Work");
    expect(text).toContain("Running 30m 00s");
    expect(text).toContain("Round 2 of 3");
    expect(text).toContain("12K tokens");
    const bar = card ? within(card).getByRole("progressbar") : null;
    expect(bar?.getAttribute("aria-valuenow")).toBe("38");
  });

  it("R-FAC-02 falls back to the list item when the detail is not loaded", () => {
    render(() =>
      createComponent(SlpcFactory, props({ items: [item({ id: 8, state: "Resolved", childTotal: 4, childDone: 1 })] })),
    );
    const card = screen.getByText("#8").closest("button");
    expect(card?.textContent).toContain("Step: Lead check");
    expect(card?.textContent).toContain("Round 1 of 3");
    expect(card?.textContent).toContain("1 of 4 done");
    expect(card ? within(card).getByRole("progressbar").getAttribute("aria-valuenow") : null).toBe("25");
  });
});

describe("R-FAC-03 left rail", () => {
  it("R-FAC-03 shows goal, rules, and each bot with its status and current work", () => {
    render(() =>
      createComponent(
        SlpcFactory,
        props({ memberIds: ["agent-1", "agent-2", "agent-3"], botStatuses: { "agent-2": "working" } }),
      ),
    );
    const rail = screen.getByRole("complementary");
    expect(within(rail).getByText("Ship the factory")).not.toBeNull();
    expect(within(rail).getByText("Only you approve items")).not.toBeNull();
    const peer = within(rail).getByText("Peer bot").closest("li");
    expect(peer?.textContent).toContain("Working");
    expect(peer?.textContent).toContain("#2 Task 2");
    const lead = within(rail).getByText("Lead bot").closest("li");
    expect(lead?.textContent).toContain("Free");
    expect(lead?.textContent).toContain("No item in progress");
    expect(within(rail).getByText("Loose bot").closest("li")?.textContent).toContain("No role");
  });
});

describe("R-FAC-04 activity feed replaces the screen previews", () => {
  it("R-FAC-04 shows the last step of each bot, newest first, and opens the group", () => {
    const one = item({ id: 3, state: "Active", assigneeAgentId: "agent-1", title: "Plan" });
    const two = item({ id: 4, state: "Active", assigneeAgentId: "agent-2", title: "Code" });
    const details = new Map([
      [
        3,
        detail(one, {
          activity: [
            activity({ id: 1, workItemId: 3, event: "assigned", createdAt: "2026-12-02T00:10:00.000Z" }),
            activity({
              id: 2,
              workItemId: 3,
              event: "updated",
              detail: "**completed:** split done\nmore",
              createdAt: "2026-12-02T00:20:00.000Z",
            }),
          ],
        }),
      ],
      [
        4,
        detail(two, {
          activity: [activity({ id: 3, workItemId: 4, event: "review", createdAt: "2026-12-02T00:50:00.000Z" })],
        }),
      ],
    ]);
    const onOpenBot = vi.fn();
    render(() => createComponent(SlpcFactory, props({ items: [one, two], details, onOpenBot })));
    const feed = screen.getByRole("region", { name: "Activity" });
    const lines = within(feed).getAllByRole("button");
    expect(lines).toHaveLength(2);
    expect(lines[0]?.textContent).toContain("Peer bot");
    expect(lines[1]?.textContent).toContain("Lead bot");
    expect(lines[0]?.textContent).toContain("Reviewed #4 Code");
    expect(lines[1]?.textContent).toContain("Updated #3 Plan");
    expect(lines[1]?.textContent).toContain("completed: split done");
    expect(lines[1]?.textContent).not.toContain("more");
    expect(screen.queryByText("Bot screens")).toBeNull();
    if (lines[1]) fireEvent.click(lines[1]);
    expect(onOpenBot).toHaveBeenCalledWith("agent-1");
  });

  it("R-FAC-04 says when no bot has activity yet", () => {
    render(() => createComponent(SlpcFactory, props()));
    expect(screen.getByText("No activity yet.")).not.toBeNull();
  });
});

describe("R-FAC-05 interface text comes from the catalog", () => {
  it("R-FAC-05 renders no raw catalog key", () => {
    render(() => createComponent(SlpcFactory, props({ memberIds: ["agent-3"] })));
    expect(document.body.textContent).not.toMatch(/slpcBoard\.factory\./);
  });
});
