// @vitest-environment node
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AgentSummary } from "@brewbot/contracts/ipc";
import { Effect } from "effect";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BrewBotDatabase } from "../brewbot-database";
import { runCauseEffect } from "../effect-boundary";
import { MailboxStore } from "../mailbox/mailbox-store";
import { slpcGroupPort } from "../slpc-board/slpc-group-port";
import { ChannelImages } from "./channel-images";
import { CHANNEL_REPLY_LIMIT } from "./channel-replies";
import { ChannelService } from "./channel-service";

const CHANNEL = "tag-channel";
const WAIT = { timeout: 5_000 };
const PERSON = { id: "you", name: "You" };
let root: string;
let database: BrewBotDatabase;
let channels: ChannelService;
let turns: number;
let errors: unknown[];

function agent(id: string, name: string): AgentSummary {
  return {
    id,
    provider: "codex",
    name,
    title: "Member",
    description: "",
    notifications: true,
    model: "gpt-5.6-luna",
    reasoningEffort: "medium",
    threadId: `thread-${id}`,
    workspacePath: `/tmp/${id}`,
    preview: "",
    updatedAt: "2026-12-24T10:00:00.000Z",
    avatarSeed: id,
    avatarHue: null,
    avatarUrl: null,
  };
}

const AGENTS = [agent("bot-lead", "Lead"), agent("bot-peer", "Peer"), agent("bot-qc", "QC")];

beforeEach(async () => {
  turns = 0;
  errors = [];
  root = await mkdtemp(join(tmpdir(), "channel-tags-"));
  database = new BrewBotDatabase(root);
  await runCauseEffect(database.initialize());
  channels = new ChannelService(
    database,
    new MailboxStore(root, join(root, "shared"), database),
    new ChannelImages(join(root, "images")),
    {
      agents: () => AGENTS,
      generate: () => Effect.die(new Error("no model in tests")),
      schedule: () => {},
      interrupt: () => Effect.void,
      busy: () => false,
      changed: () => {},
      error: (error) => {
        errors.push(error);
      },
    },
  );
  const draft = {
    name: "Tags",
    title: "Tags",
    instructions: "",
    members: AGENTS.map(({ id }) => ({ agentId: id })),
    leadAgentId: "bot-lead",
  };
  await Effect.runPromise(channels.command({ type: "save", operationId: "make", channelId: CHANNEL, draft }, PERSON));
});

afterEach(async () => {
  database.close();
  expect(errors).toEqual([]);
  await rm(root, { recursive: true, force: true });
});

const tasks = () => channels.store.tasks(CHANNEL);
const taskOf = (agentId: string) => tasks().find((task) => task.ownerAgentId === agentId);
const messages = () => channels.store.messages(CHANNEL);

async function ask(agentId: string): Promise<void> {
  await Effect.runPromise(
    channels.command(
      {
        type: "send",
        operationId: "ask",
        channelId: CHANNEL,
        text: "Do it",
        replyToMessageId: null,
        attachmentDraftIds: [],
        recipientAgentId: agentId,
      },
      PERSON,
    ),
  );
}

async function startTurn(agentId: string): Promise<string> {
  const turnId = `turn-${++turns}`;
  await Effect.runPromise(channels.wake(CHANNEL));
  const delivery = await vi.waitFor(() => {
    const found = channels.store
      .assignments(CHANNEL)
      .find((item) => item.agentId === agentId && item.deliveryId && !item.turnId);
    if (!found?.deliveryId) throw new Error("no delivery yet");
    return found.deliveryId;
  }, WAIT);
  await Effect.runPromise(channels.accepted(delivery, `session-${agentId}`, turnId));
  return turnId;
}

async function endTurn(agentId: string, turnId: string, text: string): Promise<void> {
  const threadId = channels.store.context(CHANNEL, agentId).threadId;
  channels.event({
    type: "conversation",
    snapshot: {
      agentId,
      threadId,
      activeTurnId: turnId,
      revision: 1,
      messages: [
        {
          id: `answer-${turnId}`,
          author: "assistant",
          text,
          turnId,
          createdAt: "2026-12-24T10:00:00.000Z",
          status: "completed",
          itemType: "final_answer",
        },
      ],
    },
  });
  channels.event({ type: "turn-completed", agentId, threadId, turnId, status: "completed" });
  await vi.waitFor(() => {
    const state = channels.store.assignments(CHANNEL).find((item) => item.turnId === turnId)?.state;
    if (state !== "completed") throw new Error(`still ${state}`);
  }, WAIT);
}

const reply = (agentId: string, turnId: string, args: { recipientAgentId: string; text: string }, call = "call") =>
  Effect.runPromise(channels.tool(CHANNEL, agentId, turnId, call, "channel_reply", args));

describe("a bot tags another bot in a channel", () => {
  it("asks a member that wrote nothing, by its ID or name, and the asker waits for the answer", async () => {
    await ask("bot-peer");
    const turnId = await startTurn("bot-peer");
    expect(await reply("bot-peer", turnId, { recipientAgentId: "@qc", text: "Which browser?" })).toMatchObject({
      accepted: true,
    });

    expect(messages().at(-1)?.message.text).toBe("@[QC](agent:bot-qc) Which browser?");
    expect(taskOf("bot-qc")).toMatchObject({ instruction: "Which browser?", parentTaskId: taskOf("bot-peer")?.id });

    await endTurn("bot-peer", turnId, "");
    expect(taskOf("bot-peer")?.state).toBe("waiting");
    await endTurn("bot-qc", await startTurn("bot-qc"), "Firefox");
    expect(taskOf("bot-qc")?.state).toBe("completed");
    await startTurn("bot-peer");
    expect(taskOf("bot-peer")?.state).toBe("running");
  });

  it("a member that the final answer tags is called to answer", async () => {
    await ask("bot-peer");
    await endTurn("bot-peer", await startTurn("bot-peer"), "The page is ready.\n@QC which browser do you use?");

    expect(taskOf("bot-peer")?.state).toBe("waiting");
    expect(taskOf("bot-qc")?.instruction).toBe("@QC which browser do you use?");
    expect(messages().at(-1)?.message.text).toBe("@[QC](agent:bot-qc) which browser do you use?");
  });

  it("Harness reads the final answer of a bot that did not call channel_result", async () => {
    await ask("bot-peer");
    const turnId = await startTurn("bot-peer");
    await reply("bot-peer", turnId, { recipientAgentId: "bot-qc", text: "Which browser?" });
    await endTurn("bot-peer", turnId, "");
    const port = slpcGroupPort(channels, () => PERSON);
    const taskId = taskOf("bot-peer")?.id ?? "";
    expect(port.answer(CHANNEL, taskId)).toBeNull();
    await endTurn("bot-qc", await startTurn("bot-qc"), "Firefox");
    await endTurn("bot-peer", await startTurn("bot-peer"), "R-TAG-01: PASS");
    expect(port.answer(CHANNEL, taskId)).toBe("R-TAG-01: PASS");
  });

  it("a name inside a sentence calls nobody", async () => {
    await ask("bot-peer");
    await endTurn("bot-peer", await startTurn("bot-peer"), "I fixed what @QC found.");

    expect(taskOf("bot-peer")?.state).toBe("completed");
    expect(taskOf("bot-qc")).toBeUndefined();
  });

  it("an answer that tags the asker back starts no new round", async () => {
    await ask("bot-peer");
    const turnId = await startTurn("bot-peer");
    await reply("bot-peer", turnId, { recipientAgentId: "bot-qc", text: "Which browser?" });
    await endTurn("bot-peer", turnId, "");
    await endTurn("bot-qc", await startTurn("bot-qc"), "@Peer Firefox");

    expect(tasks()).toHaveLength(2);
  });

  it("refuses an unknown member, the bot itself, and a question over the limit", async () => {
    await ask("bot-peer");
    const turnId = await startTurn("bot-peer");
    for (const recipientAgentId of ["nobody", "bot-peer"])
      expect(await reply("bot-peer", turnId, { recipientAgentId, text: "Hello?" }, recipientAgentId)).toMatchObject({
        accepted: false,
      });
    for (let index = 0; index < CHANNEL_REPLY_LIMIT; index += 1)
      await reply("bot-peer", turnId, { recipientAgentId: "bot-qc", text: `Question ${index}` }, `call-${index}`);
    expect(await reply("bot-peer", turnId, { recipientAgentId: "bot-qc", text: "One more" }, "over")).toMatchObject({
      accepted: false,
    });
  });
});
