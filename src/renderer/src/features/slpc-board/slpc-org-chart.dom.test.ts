import type {
  SlpcChannelRole,
  SlpcItemPage,
  SlpcItemsInput,
  SlpcListItem,
  SlpcOverview,
  SlpcSetRoleInput,
} from "@brewbot/contracts/ipc";
import { SlpcOrgChart, slpcCompanyHolder } from "@brewbot/ui/features/slpc-board/SlpcOrgChart";
import { fireEvent, render, screen, waitFor, within } from "@solidjs/testing-library";
import { createComponent, createRoot } from "solid-js";
import { describe, expect, it, vi } from "vitest";
import { createSlpcOrgChart } from "./slpc-org-chart";

const AGENTS = ["Boss", "Captain", "Lead", "Peer", "Spare"].map((name) => ({
  id: name.toLowerCase(),
  name,
  avatarSeed: name,
  avatarHue: null,
  avatarColor: null,
  avatarUrl: null,
}));
const ITEM: SlpcListItem = {
  id: 0,
  type: "Task",
  title: "Demo",
  description: "",
  acceptanceCriteria: "",
  state: "Active",
  priority: "P2",
  severity: null,
  parentId: null,
  assigneeAgentId: null,
  assigneeLabel: null,
  worktreePath: null,
  worktreeBranch: null,
  specPath: null,
  channelId: "a",
  rootTaskId: null,
  approvedAt: null,
  approvedBy: null,
  goal: false,
  taskOutcome: null,
  qcTaskId: null,
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-01T00:00:00.000Z",
  childTotal: 0,
  childDone: 0,
  allowedNextStates: [],
};
const role = (agentId: string, value: SlpcChannelRole["role"]): SlpcChannelRole => ({
  agentId,
  role: value,
});

const OVERVIEW: SlpcOverview = {
  stateCounts: { New: 0, Accepted: 0, Active: 0, Resolved: 0, Closed: 0, Blocked: 0, Removed: 0 },
  pendingApproval: 0,
  supervisorAgentId: null,
  chiefAgentId: null,
  leaders: [],
  departments: [{ channelId: "a", total: 9, done: 3, blocked: 1, pendingApproval: 0 }],
};

function host(initial: Record<string, SlpcChannelRole[]>, working: SlpcListItem[] = []) {
  return {
    overview: vi.fn(async () => OVERVIEW),
    roles: vi.fn(async (channelId: string) => initial[channelId] ?? []),
    items: vi.fn(async (input: SlpcItemsInput): Promise<SlpcItemPage> => {
      const items = input.filter?.state === "Active" ? working : [];
      return { items, total: items.length, page: 1 };
    }),
    setRole: vi.fn(async (_input: SlpcSetRoleInput): Promise<SlpcChannelRole[]> => []),
    onChanged: vi.fn(() => () => {}),
  };
}

const createBot = async () => "new-bot";

describe("team chart", () => {
  it("shows who leads, who works and what is missing, and changes a role, the company bots and the members", async () => {
    const onSetRole = vi.fn();
    const onSetMember = vi.fn();
    const onSetCompany = vi.fn();
    const departments = [
      {
        id: "a",
        name: "Product",
        memberIds: ["boss", "captain", "lead", "peer", "spare"],
        roles: [role("boss", "chief"), role("captain", "supervisor"), role("lead", "lead"), role("peer", "peer")],
        openItems: { peer: 2 },
      },
    ];
    render(() =>
      createComponent(SlpcOrgChart, {
        departments,
        agents: AGENTS,
        onSetRole,
        onSetMember,
        chiefId: slpcCompanyHolder(departments, "chief"),
        onSetCompany,
      }),
    );
    const chart = within(screen.getByRole("region", { name: "Team chart" }));
    expect(chart.getByTitle("2 open items")).toHaveTextContent("2");
    expect(chart.getAllByText(/This team still needs: .*QC/)[0]).toBeInTheDocument();
    const area = within(chart.getByRole("group", { name: "Product" }));
    expect(area.queryByRole("button", { name: /Boss|Captain/ })).toBeNull();
    fireEvent.click(area.getByRole("button", { name: /Lead.*Lead/ }));
    expect(await chart.findByRole("combobox", { name: "SLPC role of Lead" })).toHaveValue("lead");
    fireEvent.click(area.getByRole("button", { name: /Spare/ }));
    fireEvent.change(await chart.findByRole("combobox", { name: "SLPC role of Spare" }), { target: { value: "qc" } });
    expect(onSetRole).toHaveBeenCalledWith("a", "spare", "qc");
    fireEvent.click(chart.getByRole("button", { name: "Remove Spare" }));
    fireEvent.click(await screen.findByRole("button", { name: "Remove" }));
    expect(onSetMember).toHaveBeenCalledWith("a", "spare", false);
    fireEvent.click(await chart.findByRole("button", { name: /Boss.*Chief of staff/ }));
    const chief = await chart.findByRole("combobox", { name: "Chief of staff of all departments" });
    expect(chief).toHaveValue("boss");
    fireEvent.change(chief, { target: { value: "spare" } });
    expect(onSetCompany).toHaveBeenLastCalledWith("chief", "spare");
    fireEvent.click(chart.getByRole("button", { name: "Back" }));
    fireEvent.click(await chart.findByRole("button", { name: /Captain.*Supervisor/ }));
    const supervisor = await chart.findByRole("combobox", { name: "Supervisor" });
    expect(supervisor).toHaveValue("captain");
    fireEvent.change(supervisor, { target: { value: "spare" } });
    expect(onSetCompany).toHaveBeenLastCalledWith("supervisor", "spare");
  });

  it("a bot dropped on a department joins it and takes the first missing role", async () => {
    const port = host({ a: [role("boss", "supervisor"), role("lead", "lead"), role("peer", "peer")] });
    const join = vi.fn(async () => true);
    const { org, dispose } = createRoot((dispose) => ({
      org: createSlpcOrgChart({
        host: port,
        groups: () => [{ id: "a", name: "A", memberIds: ["boss", "lead", "peer"] }],
        active: () => true,
        agents: () => [],
        createBot,
        join,
      }),
      dispose,
    }));
    await waitFor(() => expect(org.departments()).toHaveLength(1));
    await org.setMember("a", "spare", true);
    expect(join).toHaveBeenCalledWith("a", "spare", true);
    expect(port.setRole.mock.calls).toEqual([[{ channelId: "a", agentId: "spare", role: "qc" }]]);
    await org.setMember("a", "spare", false);
    expect(join).toHaveBeenLastCalledWith("a", "spare", false);
    expect(port.setRole).toHaveBeenCalledTimes(1);
    dispose();
  });

  it("a new Supervisor joins every team before it gets the role", async () => {
    const port = host({ a: [role("lead", "lead")], b: [role("boss", "supervisor")] });
    const join = vi.fn(async () => true);
    const groups = [
      { id: "a", name: "A", memberIds: ["lead"] },
      { id: "b", name: "B", memberIds: ["boss", "spare"] },
      { id: "c", name: "No team", memberIds: ["peer"] },
    ];
    const { org, dispose } = createRoot((dispose) => ({
      org: createSlpcOrgChart({
        host: port,
        groups: () => groups,
        active: () => true,
        agents: () => [],
        createBot,
        join,
      }),
      dispose,
    }));
    await waitFor(() => expect(org.departments()).toHaveLength(3));
    await org.setCompany("supervisor", "spare");

    expect(join.mock.calls).toEqual([["a", "spare"]]);
    expect(port.setRole.mock.calls.map(([input]) => input)).toEqual([
      { channelId: "a", agentId: "spare", role: "supervisor" },
      { channelId: "b", agentId: "spare", role: "supervisor" },
    ]);
    dispose();
  });

  it("R-ORG-04 creates the missing Chief of staff once, and it joins every department that has a team", async () => {
    const port = host({ a: [role("lead", "lead")], b: [role("boss", "supervisor")], c: [] });
    const join = vi.fn(async () => true);
    const groups = ["a", "b", "c"].map((id) => ({ id, name: id, memberIds: ["lead"] }));
    const { org, dispose } = createRoot((dispose) => ({
      org: createSlpcOrgChart({
        host: port,
        groups: () => groups,
        active: () => true,
        agents: () => [{ id: "lead" }],
        createBot,
        join,
      }),
      dispose,
    }));
    await waitFor(() => expect(org.departments()).toHaveLength(3));
    await waitFor(() => expect(port.setRole).toHaveBeenCalledTimes(2));

    expect(join.mock.calls).toEqual([
      ["a", "new-bot"],
      ["b", "new-bot"],
    ]);
    expect(port.setRole.mock.calls.map(([input]) => input)).toEqual([
      { channelId: "a", agentId: "new-bot", role: "chief" },
      { channelId: "b", agentId: "new-bot", role: "chief" },
    ]);
    dispose();
  });

  it("R-ORG-04 makes the bot with the title Chief of staff lead every department", async () => {
    const port = host({ a: [role("lead", "lead")], b: [role("boss", "supervisor")], c: [] });
    const join = vi.fn(async () => true);
    const groups = ["a", "b", "c"].map((id) => ({ id, name: id, memberIds: ["lead"] }));
    const { org, dispose } = createRoot((dispose) => ({
      org: createSlpcOrgChart({
        host: port,
        groups: () => groups,
        active: () => true,
        agents: () => [{ id: "lead" }, { id: "boss", title: "Chief of staff" }],
        createBot,
        join,
      }),
      dispose,
    }));
    await waitFor(() => expect(org.departments()).toHaveLength(3));
    await waitFor(() => expect(port.setRole).toHaveBeenCalledTimes(2));

    expect(join.mock.calls).toEqual([
      ["a", "boss"],
      ["b", "boss"],
    ]);
    expect(port.setRole.mock.calls.map(([input]) => input)).toEqual([
      { channelId: "a", agentId: "boss", role: "chief" },
      { channelId: "b", agentId: "boss", role: "chief" },
    ]);
    dispose();
  });

  it("R-ORG-04 makes the bot with the title Chief of staff lead every department", async () => {
    const port = host({ a: [role("lead", "lead")], b: [role("boss", "supervisor")] });
    const groups = ["a", "b"].map((id) => ({ id, name: id, memberIds: ["lead"] }));
    const { org, dispose } = createRoot((dispose) => ({
      org: createSlpcOrgChart({
        host: port,
        groups: () => groups,
        active: () => true,
        agents: () => [],
        createBot,
        join: async () => true,
      }),
      dispose,
    }));
    await waitFor(() => expect(org.departments()).toHaveLength(2));
    expect(org.departments().map(({ counts }) => counts?.done)).toEqual([3, undefined]);
    dispose();
  });

  it("R-ORG-01 shows the factory card numbers: bots, working, idle, need you, stuck, current work, done today", async () => {
    const departments = [
      {
        id: "a",
        name: "Plant A",
        memberIds: ["lead", "peer", "spare"],
        roles: [role("lead", "lead"), role("peer", "peer")],
        counts: {
          channelId: "a",
          total: 9,
          done: 3,
          blocked: 1,
          pendingApproval: 2,
          active: 2,
          needsYou: 3,
          doneToday: 5,
          busyBots: 2,
          working: ["Fix the oven", "Pack the boxes"],
        },
      },
    ];
    render(() =>
      createComponent(SlpcOrgChart, {
        departments,
        agents: AGENTS,
        chiefId: null,
        onSetRole: () => undefined,
        onSetCompany: () => undefined,
        onOpen: () => undefined,
      }),
    );
    const area = within(screen.getByRole("group", { name: "Plant A" }));
    const statValue = (label: string) => area.getByText(label).closest(".slpc-org-stat")?.textContent ?? "";
    expect(statValue("Bots")).toContain("3");
    expect(statValue("Working")).toContain("2");
    expect(statValue("Idle")).toContain("1");
    expect(statValue("Need you")).toContain("3");
    expect(statValue("Stuck")).toContain("1");
    expect(statValue("Done today")).toContain("5");
    expect(area.getByText("Fix the oven")).toBeInTheDocument();
    expect(area.getByText("Pack the boxes")).toBeInTheDocument();
  });

  it("R-ORG-02 warns when a bot has no role, the team lacks a lead, or the lead just changed", () => {
    const departments = [
      {
        id: "a",
        name: "Plant A",
        memberIds: ["spare", "peer"],
        roles: [role("peer", "peer")],
        leadChanged: true,
        counts: { channelId: "a", total: 1, done: 0, blocked: 0, pendingApproval: 0, needsYou: 0 },
      },
    ];
    render(() =>
      createComponent(SlpcOrgChart, {
        departments,
        agents: AGENTS,
        chiefId: null,
        onSetRole: () => undefined,
        onSetCompany: () => undefined,
      }),
    );
    const area = within(screen.getByRole("group", { name: "Plant A" }));
    expect(area.getByText("Lead changed")).toBeInTheDocument();
    expect(area.getAllByText("No role").length).toBeGreaterThan(0);
    expect(area.getByText(/This team still needs: .*Lead/)).toBeInTheDocument();
  });

  it("R-ORG-02 opens the factory screen of the department behind the card button", () => {
    const onOpen = vi.fn();
    const departments = [
      {
        id: "a",
        name: "Plant A",
        memberIds: [],
        roles: [],
        counts: { channelId: "a", total: 1, done: 0, blocked: 0, pendingApproval: 0, needsYou: 0 },
      },
    ];
    render(() =>
      createComponent(SlpcOrgChart, {
        departments,
        agents: [],
        chiefId: null,
        onSetRole: () => undefined,
        onSetCompany: () => undefined,
        onOpen,
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Open the factory screen of Plant A" }));
    expect(onOpen).toHaveBeenCalledWith("a");
  });

  it("R-ORG-03 keeps the old badges when the host sends no factory numbers, and hides the open button without onOpen", () => {
    const departments = [
      {
        id: "a",
        name: "Plant A",
        memberIds: ["lead"],
        roles: [role("lead", "lead")],
        counts: { channelId: "a", total: 9, done: 3, blocked: 1, pendingApproval: 2 },
      },
    ];
    render(() =>
      createComponent(SlpcOrgChart, {
        departments,
        agents: AGENTS,
        chiefId: null,
        onSetRole: () => undefined,
        onSetCompany: () => undefined,
      }),
    );
    const area = within(screen.getByRole("group", { name: "Plant A" }));
    expect(area.queryByText("Bots")).toBeNull();
    expect(area.queryByText("Need you")).toBeNull();
    expect(area.getByText("1 blocked")).toBeInTheDocument();
    expect(area.getByText("2 to approve")).toBeInTheDocument();
    expect(area.queryByRole("button", { name: "Open the factory screen of Plant A" })).toBeNull();
  });

  it("R-ORG-02 flags a department whose lead changed between reads", async () => {
    const roles: Record<string, SlpcChannelRole[]> = { a: [role("lead", "lead")] };
    const listeners: (() => void)[] = [];
    const port = {
      ...host(roles),
      onChanged: vi.fn((listener: () => void) => {
        listeners.push(listener);
        return () => {};
      }),
    };
    const { org, dispose } = createRoot((dispose) => ({
      org: createSlpcOrgChart({
        host: port,
        groups: () => [{ id: "a", name: "A", memberIds: ["lead"] }],
        active: () => true,
        agents: () => [],
        createBot,
        join: async () => true,
      }),
      dispose,
    }));
    await waitFor(() => expect(org.departments()).toHaveLength(1));
    expect(org.departments()[0]?.leadChanged).toBe(false);
    roles.a = [role("peer", "peer"), role("boss", "lead")];
    port.roles.mockClear();
    for (const listener of listeners) listener();
    await waitFor(() => expect(org.departments()[0]?.leadChanged).toBe(true));
    dispose();
  });

  it("clears a read error when the next read works", async () => {
    const port = host({ a: [role("lead", "lead")] });
    let changed = () => {};
    const listened = {
      ...port,
      onChanged: (next: () => void) => {
        changed = next;
        return () => {};
      },
    };
    port.roles.mockRejectedValueOnce(new Error("offline"));
    const { org, dispose } = createRoot((dispose) => ({
      org: createSlpcOrgChart({
        host: listened,
        groups: () => [{ id: "a", name: "A", memberIds: ["lead"] }],
        active: () => true,
        agents: () => [],
        createBot,
        join: async () => true,
      }),
      dispose,
    }));
    await waitFor(() => expect(org.error()).toBeDefined());
    changed();

    await waitFor(() => expect(org.departments()).toHaveLength(1));
    expect(org.error()).toBeUndefined();
    dispose();
  });

  it("counts the open items of each member", async () => {
    const item = (id: number, assigneeAgentId: string | null) => ({ ...ITEM, id, assigneeAgentId });
    const port = host({ a: [role("peer", "peer")] }, [item(1, "peer"), item(2, "peer"), item(3, null)]);
    const { org, dispose } = createRoot((dispose) => ({
      org: createSlpcOrgChart({
        host: port,
        groups: () => [{ id: "a", name: "A", memberIds: ["peer"] }],
        active: () => true,
        agents: () => [],
        createBot,
        join: async () => true,
      }),
      dispose,
    }));

    await waitFor(() => expect(org.departments()[0]?.openItems).toEqual({ peer: 2 }));
    dispose();
  });
});
