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

function register(shared = true) {
  const requests: { path: string; body: unknown }[] = [];
  const calls: { method: string; actor: string }[] = [];
  const refuse = () => Effect.die(new Error("not used"));
  const applied: SlpcApplyResult = { itemId: 1, item: null };
  const { slpcBoard } = slpcBoardIpcHandlers({
    slpcBoard: {
      overview: refuse,
      items: refuse,
      item: refuse,
      applyAsAgent: refuse,
      newGoalAsAgent: refuse,
      roles: refuse,
      concurrency: refuse,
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
      factory: refuse,
      factorySeries: refuse,
      factoryRuns: refuse,
    },
    remoteServers: {
      supportsCapability: () => shared,
      request: (_serverId, path, decoder, init) =>
        Effect.sync(() => {
          requests.push({ path, body: init?.body });
          return decoder(path.endsWith("/approve") ? { items: [] } : applied);
        }),
    },
  });
  for (const [name, bind] of Object.entries(slpcBoard)) bind(`slpcBoard:${name}`);
  const call = async (name: string, serverId: string, payload: unknown, url = EVENT.senderFrame.url) => {
    const listener = registrations.get(`slpcBoard:${name}`);
    if (!listener) throw new Error(`No handler for ${name}.`);
    return listener({ ...EVENT, senderFrame: { url } }, { serverId, payload });
  };
  return { calls, requests, call };
}

describe("R-SW-13 only the person at this computer approves", () => {
  it("R-SW-13 approve on the local server reaches the board as the local person", async () => {
    const { calls, call } = register();
    await call("approve", "local", APPROVE);
    expect(calls).toEqual([{ method: "approve", actor: "you" }]);
  });

  it("R-SB-08 approve and a new goal for a joined server go to that server, not to the board here", async () => {
    const { calls, requests, call } = register();
    const goal = { channelId: "group-a", title: "Goal" };
    await call("approve", "team-server", APPROVE);
    await call("newGoal", "team-server", goal);
    expect(requests).toEqual([
      { path: "/v1/slpc-board/approve", body: APPROVE },
      { path: "/v1/slpc-board/new-goal", body: goal },
    ]);
    expect(calls).toEqual([]);
  });

  it("R-SB-08 a joined server that does not share Harness gets no request", async () => {
    const { calls, requests, call } = register(false);
    await expect(call("approve", "team-server", APPROVE)).rejects.toThrow("does not share Harness");
    expect(requests).toEqual([]);
    expect(calls).toEqual([]);
  });

  it("R-SW-13 approve from a page that is not the app is refused", async () => {
    const { calls, call } = register();
    await expect(call("approve", "local", APPROVE, "https://example.com/")).rejects.toThrow();
    expect(calls).toEqual([]);
  });
});
