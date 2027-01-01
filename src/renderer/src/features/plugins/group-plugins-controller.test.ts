import type { SlpcRole } from "@brewbot/contracts/ipc";
import { describe, expect, it } from "vitest";
import {
  createGroupPluginsController,
  installGroupPlugins,
  pendingGroupInstalls,
  ROLES_PENDING_ID,
  setUpNewGroup,
} from "./group-plugins-controller";
import type { PluginsHost } from "./plugins-port";

const message = (caught: unknown) => (caught instanceof Error ? caught.message : "error");

describe("R-SW-07 install after the group is saved", () => {
  it("R-SW-07 installs each chosen plugin in order and keeps the failed one for Retry", async () => {
    const calls: string[] = [];
    const port = {
      install: async (channelId: string, pluginId: string) => {
        calls.push(`${channelId}:${pluginId}`);
        if (pluginId === "plugin-b") throw new Error("Plugin not found.");
      },
    };
    const failed = await installGroupPlugins(
      port,
      "group-new",
      [
        { pluginId: "slpc", name: "SLPC workflow" },
        { pluginId: "plugin-b", name: "Demo writing pack" },
        { pluginId: "plugin-c", name: "Demo research pack" },
      ],
      (caught) => (caught instanceof Error ? caught.message : "error"),
    );
    expect(calls).toEqual(["group-new:slpc", "group-new:plugin-b", "group-new:plugin-c"]);
    expect(failed).toEqual([{ pluginId: "plugin-b", name: "Demo writing pack", error: "Plugin not found." }]);
    expect(pendingGroupInstalls("group-new")).toEqual(failed);
  });

  it("R-SW-07 a failed install does not run the save again: only install calls are made", async () => {
    const calls: string[] = [];
    const port = {
      install: async (_channelId: string, pluginId: string) => {
        calls.push(pluginId);
        throw new Error("down");
      },
    };
    await installGroupPlugins(port, "group-retry", [{ pluginId: "plugin-x", name: "X" }], () => "down");
    expect(calls).toEqual(["plugin-x"]);
    expect(pendingGroupInstalls("group-retry")).toHaveLength(1);
  });
});

describe("R-SW-07 SLPC roles after the group is saved", () => {
  it("R-SW-07 a failed role keeps only that role for Retry and the other roles are set", async () => {
    const roles: string[] = [];
    const port = {
      install: async () => undefined,
      setRole: async (_channelId: string, agentId: string, role: SlpcRole | null) => {
        if (agentId === "bot-qc") throw new Error("Role busy.");
        roles.push(`${agentId}:${role}`);
      },
    };
    const failures = await setUpNewGroup(port, {
      channelId: "group-roles-one",
      plugins: [],
      roles: [
        { agentId: "bot-lead", role: "lead" },
        { agentId: "bot-qc", role: "qc" },
      ],
      roleName: "SLPC team",
      message,
    });
    expect(roles).toEqual(["bot-lead:lead"]);
    expect(failures).toBe(1);
    expect(pendingGroupInstalls("group-roles-one")).toEqual([
      {
        pluginId: ROLES_PENDING_ID,
        name: "SLPC team",
        error: "Role busy.",
        roles: [{ agentId: "bot-qc", role: "qc" }],
      },
    ]);
  });

  it("R-SW-07 a failed install and a failed role are two failures that the dialog reports once", async () => {
    const port = {
      install: async () => {
        throw new Error("Plugin not found.");
      },
      setRole: async () => {
        throw new Error("Role busy.");
      },
    };
    const failures = await setUpNewGroup(port, {
      channelId: "group-two-failures",
      plugins: [{ pluginId: "plugin-b", name: "Demo writing pack" }],
      roles: [{ agentId: "bot-lead", role: "lead" }],
      roleName: "SLPC team",
      message,
    });
    expect(failures).toBe(2);
    expect(pendingGroupInstalls("group-two-failures").map((entry) => entry.pluginId)).toEqual([
      "plugin-b",
      ROLES_PENDING_ID,
    ]);
  });

  it("R-SW-07 Retry on a failed role sends the role again and clears its entry", async () => {
    const failing = {
      install: async () => undefined,
      setRole: async () => {
        throw new Error("Role busy.");
      },
    };
    await setUpNewGroup(failing, {
      channelId: "group-roles-retry",
      plugins: [],
      roles: [{ agentId: "bot-qc", role: "qc" }],
      roleName: "SLPC team",
      message,
    });
    const calls: string[] = [];
    const unused = async (): Promise<never> => {
      throw new Error("not used");
    };
    const port: PluginsHost = {
      list: async () => [],
      preview: async () => null,
      previewGithub: unused,
      agentInstall: unused,
      agentUninstall: unused,
      agentRetry: unused,
      agentUsage: async () => [],
      add: unused,
      updatePreview: unused,
      update: unused,
      remove: unused,
      groupsUsing: async () => [],
      groupPlugins: async () => [],
      channelNames: async () => [],
      install: unused,
      uninstall: unused,
      retry: unused,
      agentSkills: async () => [],
      setRole: async (channelId, agentId, role) => {
        calls.push(`${channelId}:${agentId}:${role}`);
      },
      supervisor: async () => null,
      chief: async () => null,
      createCompanyBot: async () => "new-bot",
      roles: async () => [],
      onChanged: () => () => undefined,
    };
    const controller = createGroupPluginsController(port, "group-roles-retry", message);
    await controller.retryRoles([{ agentId: "bot-qc", role: "qc" }]);
    expect(calls).toEqual(["group-roles-retry:bot-qc:qc"]);
    expect(pendingGroupInstalls("group-roles-retry")).toEqual([]);
    controller.dispose();
  });
});
