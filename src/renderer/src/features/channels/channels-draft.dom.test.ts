import type { Channel } from "@brewbot/contracts/ipc";
import { createStore } from "solid-js";
import { expect, it } from "vitest";
import { channelDraftOf } from "./channels-draft";

it("makes a draft of a stored channel that can cross to the main process", () => {
  const channel: Channel = {
    id: "launch",
    name: "Launch",
    title: "",
    instructions: "",
    members: [{ agentId: "a" }],
    leadAgentId: "a",
    icon: { name: "code", hue: 210 },
    archived: false,
    revision: 1,
    createdAt: "2026-12-26T00:00:00.000Z",
  };
  const [state] = createStore({ channels: [channel] });
  const stored = state.channels[0];
  if (!stored) throw new Error("The channel is missing.");
  expect(() => structuredClone(stored.icon)).toThrow();
  expect(structuredClone(channelDraftOf(stored))).toMatchObject({ icon: { name: "code", hue: 210 } });
});
