import type { SlpcChannelRole, SlpcSetRoleInput } from "@brewbot/contracts/ipc";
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
const role = (agentId: string, value: SlpcChannelRole["role"]): SlpcChannelRole => ({
  agentId,
  role: value,
});

function host(initial: Record<string, SlpcChannelRole[]>) {
  return {
    roles: vi.fn(async (channelId: string) => initial[channelId] ?? []),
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
});
