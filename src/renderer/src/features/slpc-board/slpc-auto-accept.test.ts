import type { SlpcBoardSettings } from "@brewbot/contracts/ipc";
import { createRoot } from "solid-js";
import { expect, it, vi } from "vitest";
import { createSlpcAutoAccept } from "./slpc-auto-accept";

it("turns auto accept on for the open channel and keeps the other channels", async () => {
  let saved: SlpcBoardSettings = { enabled: true, autoAcceptChannels: ["channel-b"] };
  const host = {
    settings: async () => saved,
    setSettings: async (next: SlpcBoardSettings) => {
      saved = next;
      return next;
    },
    onChanged: () => () => undefined,
  };
  const { setting, dispose } = createRoot((stop) => ({
    setting: createSlpcAutoAccept(host, () => "channel-a"),
    dispose: stop,
  }));
  await vi.waitFor(() => expect(setting()?.on).toBe(false));
  setting()?.onChange(true);
  await vi.waitFor(() => expect(setting()?.on).toBe(true));
  expect(saved).toEqual({ enabled: true, autoAcceptChannels: ["channel-b", "channel-a"] });
  setting()?.onAutopilot(2);
  await vi.waitFor(() => expect(setting()?.autopilotUntil).toBeDefined());
  expect(Math.round((Date.parse(saved.autopilotUntil?.["channel-a"] ?? "") - Date.now()) / 60_000)).toBe(120);
  setting()?.onAutopilot(null);
  await vi.waitFor(() => expect(setting()?.autopilotUntil).toBeUndefined());
  expect(saved.autopilotUntil).toEqual({});
  dispose();
});
