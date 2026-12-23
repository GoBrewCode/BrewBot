// @vitest-environment node

import type { SlpcApplyResult } from "@brewbot/contracts/ipc";
import { Effect } from "effect";
import { describe, expect, it, vi } from "vitest";
import { slpcBoardIpcHandlers } from "./slpc-board-handlers";

const { registrations } = vi.hoisted(() => ({
  registrations: new Map<string, (event: unknown, payload?: unknown) => unknown>(),
}));

vi.mock("electron", () => ({
  ipcMain: {
    handle(channel: string, listener: (event: unknown, payload?: unknown) => unknown) {
      registrations.set(channel, listener);
    },
  },
}));

const EVENT = { senderFrame: { url: "openbot-app://app/index.html" }, sender: { id: 1 } };
const APPROVE = { channelId: "group-a", items: [{ itemId: 1, updatedAt: "2026-12-23T10:00:00.000Z" }] };

function register() {
  const calls: { method: string; actor: string }[] = [];
  const refuse = () => Effect.die(new Error("not used"));
  const applied: SlpcApplyResult = { itemId: 1, item: null };
  const { slpcBoard } = slpcBoardIpcHandlers({
    slpcBoard: {
      overview: refuse,
      items: refuse,
      item: refuse,
      applyAsAgent: refuse,
      roles: refuse,
      setRole: refuse,
      settings: refuse,
      setSettings: refuse,
      apply: (_change, actor) =>
        Effect.sync(() => {
          calls.push({ method: "apply", actor });
          return applied;
        }),
      newGoal: (_input, actor) =>
        Effect.sync(() => {
          calls.push({ method: "newGoal", actor });
          return applied;
        }),
      approve: (_input, actor) =>
        Effect.sync(() => {
          calls.push({ method: "approve", actor });
          return { items: [] };
        }),
      dropItem: refuse,
      deleteItem: refuse,
      askForChanges: refuse,
    },
  });
  for (const [name, bind] of Object.entries(slpcBoard)) bind(`slpcBoard:${name}`);
  const call = async (name: string, serverId: string, payload: unknown, url = EVENT.senderFrame.url) => {
    const listener = registrations.get(`slpcBoard:${name}`);
    if (!listener) throw new Error(`No handler for ${name}.`);
    return listener({ ...EVENT, senderFrame: { url } }, { serverId, payload });
  };
  return { calls, call };
}

describe("R-SW-13 only the person at this computer approves", () => {
  it("R-SW-13 approve on the local server reaches the board as the local person", async () => {
    const { calls, call } = register();
    await call("approve", "local", APPROVE);
    expect(calls).toEqual([{ method: "approve", actor: "you" }]);
  });

  it("R-SW-13 approve, a new goal and an approval intervention for a remote server never reach the board", async () => {
    const { calls, call } = register();
    const intervention = {
      kind: "intervention",
      itemId: 1,
      type: "approval",
      source: "human",
      description: "Approved",
    };
    await expect(call("approve", "team-server", APPROVE)).rejects.toThrow();
    await expect(call("newGoal", "team-server", { channelId: "group-a", title: "Goal" })).rejects.toThrow();
    await expect(call("apply", "team-server", intervention)).rejects.toThrow();
    expect(calls).toEqual([]);
  });

  it("R-SW-13 approve from a page that is not the app is refused", async () => {
    const { calls, call } = register();
    await expect(call("approve", "local", APPROVE, "https://example.com/")).rejects.toThrow();
    expect(calls).toEqual([]);
  });
});
