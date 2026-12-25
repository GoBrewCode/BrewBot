import type {
  SlpcChannelRole,
  SlpcItemPage,
  SlpcItemsInput,
  SlpcListItem,
  SlpcSetRoleInput,
} from "@brewbot/contracts/ipc";
import { SlpcOrgChart, slpcSupervisorOf } from "@brewbot/ui/features/slpc-board/SlpcOrgChart";
import { fireEvent, render, screen, waitFor, within } from "@solidjs/testing-library";
import { createComponent, createRoot } from "solid-js";
import { describe, expect, it, vi } from "vitest";
import { createSlpcOrgChart } from "./slpc-org-chart";

const AGENTS = ["Boss", "Lead", "Peer", "Spare"].map((name) => ({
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

function host(initial: Record<string, SlpcChannelRole[]>, working: SlpcListItem[] = []) {
  return {
    roles: vi.fn(async (channelId: string) => initial[channelId] ?? []),
    items: vi.fn(async (input: SlpcItemsInput): Promise<SlpcItemPage> => {
      const items = input.filter?.state === "Active" ? working : [];
      return { items, total: items.length, page: 1 };
    }),
    setRole: vi.fn(async (_input: SlpcSetRoleInput): Promise<SlpcChannelRole[]> => []),
    onChanged: vi.fn(() => () => {}),
  };
}

describe("team chart", () => {
  it("shows who leads, who works and what is missing, and changes a role", () => {
    const onSetRole = vi.fn();
    const departments = [
      {
        id: "a",
        name: "Product",
        memberIds: ["boss", "lead", "peer", "spare"],
        roles: [role("boss", "supervisor"), role("lead", "lead"), role("peer", "peer")],
        openItems: { peer: 2 },
      },
    ];
    render(() =>
      createComponent(SlpcOrgChart, {
        departments,
        supervisorId: slpcSupervisorOf(departments),
        agents: AGENTS,
        onSetRole,
        onSetSupervisor: vi.fn(),
      }),
    );
    const chart = within(screen.getByRole("region", { name: "Team chart" }));
    expect(chart.getByRole("combobox", { name: "Supervisor of all teams" })).toHaveValue("boss");
    expect(chart.getByRole("combobox", { name: "SLPC role of Lead" })).toHaveValue("lead");
    expect(chart.queryByRole("combobox", { name: "SLPC role of Boss" })).toBeNull();
    expect(chart.getByTitle("2 open items")).toHaveTextContent("2");
    expect(chart.getByText("No QC: finished work waits for you")).toBeInTheDocument();
    fireEvent.change(chart.getByRole("combobox", { name: "SLPC role of Spare" }), { target: { value: "qc" } });
    expect(onSetRole).toHaveBeenCalledWith("a", "spare", "qc");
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
      org: createSlpcOrgChart({ host: port, groups: () => groups, active: () => true, join }),
      dispose,
    }));
    await waitFor(() => expect(org.departments()).toHaveLength(3));
    await org.setSupervisor("spare");

    expect(join.mock.calls).toEqual([["a", "spare"]]);
    expect(port.setRole.mock.calls.map(([input]) => input)).toEqual([
      { channelId: "a", agentId: "spare", role: "supervisor" },
      { channelId: "b", agentId: "spare", role: "supervisor" },
    ]);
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
        join: async () => true,
      }),
      dispose,
    }));

    await waitFor(() => expect(org.departments()[0]?.openItems).toEqual({ peer: 2 }));
    dispose();
  });
});
