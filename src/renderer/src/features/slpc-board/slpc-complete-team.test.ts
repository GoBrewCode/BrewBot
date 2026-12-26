import type { Channel, ChannelDraft, SlpcChannelRole, SlpcRole } from "@brewbot/contracts/ipc";
import { expect, it, vi } from "vitest";
import { completeSlpcTeam } from "./slpc-complete-team";

function team(id: string, members: string[]): Channel {
  return {
    id,
    name: id,
    title: "",
    instructions: "",
    members: members.map((agentId) => ({ agentId })),
    leadAgentId: null,
    archived: false,
    revision: 1,
    createdAt: "2026-12-26T00:00:00.000Z",
  };
}

function setup(roles: SlpcChannelRole[], supervisorId: string | null = null) {
  const save = vi.fn(async (_id: string, _draft: ChannelDraft) => true);
  const createBot = vi.fn(async (role: SlpcRole) => `new-${role}`);
  const setRole = vi.fn(async () => undefined);
  const channels = [team("launch", ["a", "b"])];
  const run = () =>
    completeSlpcTeam({
      channelId: "launch",
      channels,
      supervisorId,
      roles: async () => roles,
      save,
      createBot,
      setRole,
    });
  return { run, save, createBot, setRole };
}

it("adds a bot for each role that the team does not have", async () => {
  const { run, save, setRole } = setup([
    { agentId: "a", role: "lead" },
    { agentId: "b", role: "peer" },
  ]);
  await run();
  expect(save.mock.calls[0]?.[1].members.map(({ agentId }) => agentId)).toEqual(["a", "b", "new-supervisor", "new-qc"]);
  expect(setRole.mock.calls).toEqual([
    ["launch", "new-supervisor", "supervisor"],
    ["launch", "new-qc", "qc"],
  ]);
});

it("uses the Supervisor of the other teams, and does not count a bot that left the channel", async () => {
  const { run, createBot, save } = setup(
    [
      { agentId: "gone", role: "lead" },
      { agentId: "a", role: "peer" },
      { agentId: "b", role: "qc" },
    ],
    "boss",
  );
  await run();
  expect(createBot.mock.calls.map(([role]) => role)).toEqual(["lead"]);
  expect(save.mock.calls[0]?.[1].leadAgentId).toBe("new-lead");
});

it("does not create the bots again after the channel could not be saved", async () => {
  const { run, createBot, save } = setup([
    { agentId: "a", role: "lead" },
    { agentId: "b", role: "peer" },
  ]);
  save.mockResolvedValueOnce(false);
  await expect(run()).rejects.toThrow();
  await run();
  expect(createBot).toHaveBeenCalledTimes(2);
});
