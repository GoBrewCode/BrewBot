import type { Channel, SlpcChannelRole, SlpcRole } from "@brewbot/contracts/ipc";
import { SlpcRoleSelect } from "@brewbot/ui/features/slpc-board/SlpcRoleSelect";
import { fireEvent, render, screen } from "@solidjs/testing-library";
import { flush } from "solid-js";
import { describe, expect, it, vi } from "vitest";
import { createSlpcChannelRoles } from "./slpc-channel-roles";
import { appointCompanyRole } from "./slpc-company";

const other: Channel = {
  id: "group-2",
  name: "Other room",
  title: "",
  instructions: "",
  members: [],
  leadAgentId: "agent-9",
  archived: false,
  revision: 1,
  createdAt: "2026-12-24T00:00:00.000Z",
};

async function settle(): Promise<void> {
  for (let turn = 0; turn < 3; turn += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
    flush();
  }
}

async function chooseSupervisor(save: () => Promise<boolean>) {
  let saved: SlpcChannelRole[] = [{ agentId: "agent-2", role: "peer" }];
  let changed: () => void = () => undefined;
  const host = {
    roles: vi.fn(
      async (channelId: string): Promise<SlpcChannelRole[]> =>
        channelId === "group-2" ? [{ agentId: "agent-9", role: "supervisor" }] : saved,
    ),
    setRole: vi.fn(async ({ agentId, role }: { agentId: string; role: SlpcRole | null }) => {
      saved = role ? [{ agentId, role }] : [];
      return saved;
    }),
    onChanged: vi.fn((listener: () => void) => {
      changed = listener;
      return () => undefined;
    }),
  };
  const errors: unknown[] = [];
  const results: boolean[] = [];
  const shown: string[] = [];
  render(() => {
    const roles = createSlpcChannelRoles(
      () => host,
      () => "group-1",
    );
    return SlpcRoleSelect({
      agentName: "Agent demo",
      get value() {
        return roles.roleOf("agent-2");
      },
      onChange: (role) => {
        const join = () =>
          appointCompanyRole({
            agentId: "agent-2",
            role: "supervisor",
            setRole: async () => undefined,
            channels: [other],
            exceptChannelId: "group-1",
            roles: host.roles,
            save: async () => {
              changed();
              await settle();
              shown.push(select.value);
              return save();
            },
          });
        roles.setRole("agent-2", role, join).then(
          (ok) => results.push(ok),
          (error) => errors.push(error),
        );
      },
    });
  });
  const select = screen.getByRole<HTMLSelectElement>("combobox", { name: "SLPC role of Agent demo" });
  await settle();
  expect(select.value).toBe("peer");
  fireEvent.change(select, { target: { value: "supervisor" } });
  await settle();
  await settle();
  return { select, host, errors, results, shown };
}

describe("R-MEM-01 role choice that needs other groups joined first", () => {
  it("R-MEM-01 shows the saved role again when joining returns false", async () => {
    const run = await chooseSupervisor(async () => false);
    expect(run.results).toEqual([false]);
    expect(run.host.setRole).not.toHaveBeenCalled();
    expect(run.select.value).toBe("peer");
  });

  it("R-MEM-01 shows the saved role again when joining throws", async () => {
    const run = await chooseSupervisor(async () => {
      throw new Error("join failed");
    });
    expect(run.errors).toEqual([new Error("join failed")]);
    expect(run.host.setRole).not.toHaveBeenCalled();
    expect(run.select.value).toBe("peer");
  });

  it("R-MEM-01 R-MEM-02 keeps the chosen role through the join and the save", async () => {
    const run = await chooseSupervisor(async () => true);
    expect(run.shown).toEqual(["supervisor"]);
    expect(run.results).toEqual([true]);
    expect(run.select.value).toBe("supervisor");
  });
});
