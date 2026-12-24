import type { SlpcChannelRole } from "@brewbot/contracts/ipc";
import { createRoot, flush } from "solid-js";
import { describe, expect, it, vi } from "vitest";
import { createSlpcChannelRoles } from "./slpc-channel-roles";

function fakeHost(initial: SlpcChannelRole[]) {
  let current = initial;
  const host = {
    roles: vi.fn(async () => current),
    setRole: vi.fn(async ({ agentId, role }: { agentId: string; role: SlpcChannelRole["role"] | null }) => {
      current = current.filter((entry) => entry.agentId !== agentId);
      if (role) current = [...current, { agentId, role }];
      return current;
    }),
    onChanged: vi.fn(() => () => undefined),
  };
  return { host };
}

async function settle(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
  flush();
  await new Promise((resolve) => setTimeout(resolve, 0));
  flush();
}

describe("R-SW-09 channel roles controller", () => {
  it("R-SW-09 reports no role for an agent that has none in the group", async () => {
    const { host } = fakeHost([]);
    await createRoot(async (dispose) => {
      const roles = createSlpcChannelRoles(
        () => host,
        () => "group-1",
      );
      await settle();
      expect(roles.roleOf("agent-2")).toBeNull();
      dispose();
    });
  });

  it("R-SW-09 setRole sends the role for the group and keeps the chosen role shown", async () => {
    const { host } = fakeHost([]);
    await createRoot(async (dispose) => {
      const roles = createSlpcChannelRoles(
        () => host,
        () => "group-1",
      );
      await settle();
      const applied = roles.setRole("agent-2", "peer");
      expect(roles.roleOf("agent-2")).toBe("peer");
      await applied;
      expect(host.setRole).toHaveBeenCalledWith({ channelId: "group-1", agentId: "agent-2", role: "peer" });
      expect(roles.roleOf("agent-2")).toBe("peer");
      dispose();
    });
  });

  it("R-SW-09 setRole shows the chosen role before the backend answers, with no old-value flash", async () => {
    const { host } = fakeHost([]);
    let release: (() => void) | null = null;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    host.setRole.mockImplementation(async () => {
      await gate;
      return [];
    });
    await createRoot(async (dispose) => {
      const roles = createSlpcChannelRoles(
        () => host,
        () => "group-1",
      );
      await settle();
      const applied = roles.setRole("agent-2", "lead");
      expect(roles.roleOf("agent-2")).toBe("lead");
      release?.();
      await applied;
      expect(roles.roleOf("agent-2")).toBeNull();
      dispose();
    });
  });

  it("R-SW-09 setRole reads the saved roles again when the save fails", async () => {
    const { host } = fakeHost([{ agentId: "agent-2", role: "qc" }]);
    host.setRole.mockRejectedValue(new Error("save failed"));
    await createRoot(async (dispose) => {
      const roles = createSlpcChannelRoles(
        () => host,
        () => "group-1",
      );
      await settle();
      await expect(roles.setRole("agent-2", "lead")).rejects.toThrow("save failed");
      expect(roles.roleOf("agent-2")).toBe("qc");
      dispose();
    });
  });

  it("R-SW-09 clearing a role sends null and clears the shown role at once", async () => {
    const { host } = fakeHost([{ agentId: "agent-2", role: "qc" }]);
    await createRoot(async (dispose) => {
      const roles = createSlpcChannelRoles(
        () => host,
        () => "group-1",
      );
      await settle();
      const applied = roles.setRole("agent-2", null);
      expect(roles.roleOf("agent-2")).toBeNull();
      await applied;
      expect(host.setRole).toHaveBeenCalledWith({ channelId: "group-1", agentId: "agent-2", role: null });
      expect(roles.roleOf("agent-2")).toBeNull();
      dispose();
    });
  });

  it("R-SW-09 with no group or no host nothing is read or sent", async () => {
    const { host } = fakeHost([]);
    await createRoot(async (dispose) => {
      const roles = createSlpcChannelRoles(
        () => undefined,
        () => "group-1",
      );
      await settle();
      await roles.setRole("agent-2", "peer");
      expect(host.roles).not.toHaveBeenCalled();
      expect(host.setRole).not.toHaveBeenCalled();
      dispose();
    });
  });
});
