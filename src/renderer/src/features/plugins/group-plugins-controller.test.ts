import { describe, expect, it } from "vitest";
import { installGroupPlugins, pendingGroupInstalls } from "./group-plugins-controller";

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
