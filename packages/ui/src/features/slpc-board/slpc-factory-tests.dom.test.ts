import type { SlpcChannelRole, SlpcListItem } from "@brewbot/contracts/ipc";
import { cleanup, render, screen, within } from "@solidjs/testing-library";
import { createComponent } from "@solidjs/web";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SlpcFactory, type SlpcFactoryProps } from "./SlpcFactory";
import { SlpcOrgChart } from "./SlpcOrgChart";
import type { SlpcBoardAgent } from "./slpc-board-model";
import { FACTORY_COLUMNS, type FactoryColumn, factoryColumnOf, factoryColumns } from "./slpc-factory";

afterEach(() => cleanup());

function item(patch: Partial<SlpcListItem> & { id: number; state: SlpcListItem["state"] }): SlpcListItem {
  const { id, state, ...rest } = patch;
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
    id,
    state,
    ...rest,
  };
}

const AGENTS: readonly SlpcBoardAgent[] = [
  { id: "agent-1", name: "Lead bot", avatarSeed: "seed-1", avatarHue: null, avatarColor: null, avatarUrl: null },
  { id: "agent-2", name: "Peer bot", avatarSeed: "seed-2", avatarHue: null, avatarColor: null, avatarUrl: null },
];

const ROLES: readonly SlpcChannelRole[] = [
  { agentId: "agent-1", role: "lead" },
  { agentId: "agent-2", role: "peer" },
];

function props(patch: Partial<SlpcFactoryProps> = {}): SlpcFactoryProps {
  return {
    title: "Factory A",
    goal: "Ship the factory",
    rules: ["Only you approve items"],
    items: [item({ id: 1, state: "New", approvedAt: null }), item({ id: 2, state: "Active" })],
    agents: AGENTS,
    roles: ROLES,
    now: Date.parse("2027-01-01T00:00:00Z"),
    onSelectItem: vi.fn(),
    onApproveAll: vi.fn(),
    onOpenBot: vi.fn(),
    ...patch,
  };
}

describe("R-TST-01 maps every SLPC state to the right factory column", () => {
  // state, patch, expected column — all seven SLPC states, the three "bot waits on
  // the person" flags, and the approval dimension (pendingApproval goes to Needs you).
  const cases: readonly (readonly [string, Partial<SlpcListItem>, FactoryColumn | null])[] = [
    ["New already approved", { state: "New" }, "todo"],
    ["Accepted already approved", { state: "Accepted" }, "todo"],
    ["Active", { state: "Active" }, "doing"],
    ["Resolved", { state: "Resolved" }, "checking"],
    ["Closed", { state: "Closed" }, "done"],
    ["Blocked", { state: "Blocked" }, "needsYou"],
    ["Removed", { state: "Removed" }, null],
    ["New pending approval", { state: "New", approvedAt: null }, "needsYou"],
    ["Accepted pending approval", { state: "Accepted", approvedAt: null }, "needsYou"],
    ["Active waiting for the bot's answer", { state: "Active", interruptedTaskId: "run-1" }, "needsYou"],
    ["Active with a task outcome", { state: "Active", taskOutcome: "failed" }, "needsYou"],
  ];

  it.each(cases)("%s lands in %s", (_label, patch, expected) => {
    const base = item({ id: 100, state: "Active" });
    expect(factoryColumnOf({ ...base, ...patch })).toBe(expected);
  });

  it("splits a mixed board into the five columns in the fixed order", () => {
    const items = [
      item({ id: 1, state: "New" }),
      item({ id: 2, state: "Active" }),
      item({ id: 3, state: "Resolved" }),
      item({ id: 4, state: "Blocked" }),
      item({ id: 5, state: "Closed" }),
      item({ id: 6, state: "Removed" }),
      item({ id: 7, state: "Accepted", approvedAt: null }),
    ];
    const columns = factoryColumns(items);
    expect(columns.map(({ column }) => column)).toEqual([...FACTORY_COLUMNS]);
    expect(columns.map(({ items: list }) => list.map(({ id }) => id))).toEqual([[1], [2], [3], [4, 7], [5]]);
  });

  it("renders the five column headers and the waiting card in Needs you on screen", () => {
    render(() =>
      createComponent(SlpcFactory, {
        ...props({
          items: [
            item({ id: 11, state: "New", approvedAt: null }),
            item({ id: 12, state: "Active" }),
            item({ id: 13, state: "Resolved" }),
            item({ id: 14, state: "Blocked" }),
            item({ id: 15, state: "Closed" }),
          ],
        }),
      }),
    );
    for (const label of ["To do", "Doing", "Checking", "Needs you", "Done"]) {
      expect(screen.getAllByText(label).length).toBeGreaterThan(0);
    }
    const blockedCard = screen.getByText("#14").closest("button");
    expect(blockedCard?.textContent).toContain("Waiting for you");
    const closedCard = screen.getByText("#15").closest("button");
    expect(closedCard?.textContent).not.toContain("Waiting for you");
  });
});

describe("R-TST-02 org-chart warnings and factory card fields", () => {
  const orgProps = (patch: Partial<Parameters<typeof SlpcOrgChart>[0]> = {}) => ({
    departments: [
      {
        id: "a",
        name: "Plant A",
        memberIds: ["agent-1", "agent-2"],
        roles: [] satisfies readonly SlpcChannelRole[],
      },
    ],
    agents: AGENTS,
    chiefId: null,
    onSetRole: vi.fn(),
    onSetCompany: vi.fn(),
    ...patch,
  });

  it("warns when a bot has no role", () => {
    render(() => createComponent(SlpcOrgChart, orgProps()));
    const area = within(screen.getByRole("group", { name: "Plant A" }));
    expect(area.getAllByText("No role").length).toBe(2);
  });

  it("warns when the department has no lead", () => {
    render(() => createComponent(SlpcOrgChart, orgProps()));
    const area = within(screen.getByRole("group", { name: "Plant A" }));
    expect(area.queryByText("Lead")).toBeNull();
  });

  it("shows the new lead after the lead was changed", () => {
    render(() =>
      createComponent(
        SlpcOrgChart,
        orgProps({
          departments: [
            {
              id: "a",
              name: "Plant A",
              memberIds: ["agent-1", "agent-2"],
              roles: [{ agentId: "agent-2", role: "lead" } satisfies SlpcChannelRole],
            },
          ],
        }),
      ),
    );
    const area = within(screen.getByRole("group", { name: "Plant A" }));
    expect(area.getByText("Lead")).not.toBeNull();
    const leadCard = area.getByText("Peer bot").closest("button");
    expect(leadCard?.textContent).toContain("Lead");
  });

  it("renders factory cards with id, type, bot, title and the waiting flag", () => {
    render(() =>
      createComponent(SlpcFactory, {
        ...props({
          items: [item({ id: 21, state: "Active", assigneeAgentId: "agent-2" }), item({ id: 22, state: "Blocked" })],
        }),
      }),
    );
    const good = screen.getByText("#21").closest("button");
    expect(good?.textContent).toContain("Task");
    expect(good?.textContent).toContain("Peer bot");
    expect(good?.textContent).toContain("Task 21");
    expect(good?.textContent).not.toContain("Waiting for you");
    const blocked = screen.getByText("#22").closest("button");
    expect(blocked?.textContent).toContain("Waiting for you");
  });
});
