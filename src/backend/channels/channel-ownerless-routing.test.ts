// @vitest-environment node
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AgentSummary, ChannelTask } from "@brewbot/contracts/ipc";
import { sourceText } from "@brewbot/i18n/source";
import { Effect } from "effect";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BrewBotDatabase } from "../brewbot-database";
import { runCauseEffect } from "../effect-boundary";
import { MailboxStore } from "../mailbox/mailbox-store";
import { ChannelOperationError } from "./channel-effects";
import { ChannelImages } from "./channel-images";
import { ChannelService } from "./channel-service";

const CHANNEL = "route-owner";
const PERSON = { id: "you", name: "You" };
let root: string;
let database: BrewBotDatabase;
let channels: ChannelService;
let errors: unknown[];
let projectHook: () => Effect.Effect<void> = () => Effect.void;
let leadAnswer: Effect.Effect<string, ChannelOperationError>;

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

const AGENTS = [agent("bot-lead", "Lead"), agent("bot-peer", "Peer")];

beforeEach(async () => {
  errors = [];
  leadAnswer = Effect.die(new Error("no model in tests"));
  root = await mkdtemp(join(tmpdir(), "route-owner-"));
  database = new BrewBotDatabase(root);
  await runCauseEffect(database.initialize());
  channels = new ChannelService(
    database,
    new MailboxStore(root, join(root, "shared"), database),
    new ChannelImages(join(root, "images")),
    {
      agents: () => AGENTS,
      generate: () => leadAnswer,
      schedule: () => {},
      interrupt: () => Effect.void,
      busy: () => false,
      changed: () => {},
      error: (error) => {
        errors.push(error);
      },
      removeProjectWorktrees: () => projectHook(),
    },
  );
  const draft = {
    name: "Route",
    title: "Route",
    instructions: "",
    members: AGENTS.map(({ id }) => ({ agentId: id })),
    leadAgentId: "bot-lead",
  };
  await Effect.runPromise(channels.command({ type: "save", operationId: "make", channelId: CHANNEL, draft }, PERSON));
});

describe("deleting a channel with a failing project hook", () => {
  it("still deletes the channel", async () => {
    projectHook = () => Effect.die(new Error("the project hook broke"));

    await Effect.runPromise(channels.deleteChannel(CHANNEL));

    const row = database.connection
      .prepare("SELECT channel_id FROM projection_channels WHERE channel_id = ?")
      .get(CHANNEL);
    expect(row).toBeUndefined();
    expect(errors).toHaveLength(1);
    errors = [];
  });
});

afterEach(async () => {
  database.close();
  expect(errors).toEqual([]);
  await rm(root, { recursive: true, force: true });
});

const tasks = () => channels.store.tasks(CHANNEL);
const messages = () => channels.store.messages(CHANNEL);

const send = (text: string) =>
  Effect.runPromise(
    channels.command(
      {
        type: "send",
        operationId: "send",
        channelId: CHANNEL,
        text,
        replyToMessageId: null,
        attachmentDraftIds: [],
        recipientAgentId: null,
      },
      PERSON,
    ),
  );

describe("a task from a person message in a channel", () => {
  it("R-ROUT-01: goes to the member that the lead selects when the message names nobody", async () => {
    leadAnswer = Effect.succeed('{"agentIds":["m2"]}');
    await send("cái tính năng agent factory dùng sao");
    await vi.waitFor(() => expect(tasks().at(-1)?.ownerAgentId).toBe("bot-peer"));
    expect(tasks().at(-1)?.state).toBe("queued");
    expect(messages().some((item) => item.author.kind === "coordinator")).toBe(false);
  });

  it("R-ROUT-01: posts one note with the reason when the lead cannot select a member", async () => {
    const reason = sourceText("error.backend.channelLeadBilling");
    leadAnswer = Effect.fail(new ChannelOperationError({ cause: new Error(reason) }));
    await send("Do it");
    await vi.waitFor(() => expect(tasks().at(-1)?.state).toBe("paused"));
    const notes = messages().filter((item) => item.author.kind === "coordinator");
    expect(notes.map((item) => item.message.text)).toEqual([reason]);
  });

  it("R-ROUT-02: a paused ownerless task posts a channel note with ways to continue", async () => {
    await send("Do it");
    const seeded = tasks().at(-1);
    if (!seeded) throw new Error("no seeded task");
    const ownerless: ChannelTask = {
      ...seeded,
      id: "task-ownerless",
      rootTaskId: "task-ownerless",
      ownerAgentId: null,
    };
    channels.store.update(channels.store.get(CHANNEL), { tasks: [ownerless] });
    await Effect.runPromise(
      channels.command(
        { type: "stop", operationId: "stop", channelId: CHANNEL, taskId: ownerless.id, recipientAgentId: null },
        PERSON,
      ),
    );
    await Effect.runPromise(channels.wake(CHANNEL));
    const note = messages().at(-1);
    expect(note?.author.name).toBe("Coordinator");
    expect(note?.message.text).toContain("Lead");
    expect(note?.message.text).toContain("reassign");
  });

  it("R-ROUT-02: recover labels a paused ownerless task with a note instead of silence", async () => {
    await send("Do it");
    const seeded = tasks().at(-1);
    if (!seeded) throw new Error("no seeded task");
    const ownerless: ChannelTask = {
      ...seeded,
      id: "task-ownerless",
      rootTaskId: "task-ownerless",
      requestMessageId: seeded.requestMessageId,
      ownerAgentId: null,
      state: "paused",
      error: null,
    };
    channels.store.update(channels.store.get(CHANNEL), { tasks: [ownerless] });
    expect(messages().some((item) => item.message.text.includes("reassign"))).toBe(false);
    await Effect.runPromise(channels.recover());
    expect(messages().at(-1)?.message.text).toContain("reassign");
    expect(tasks().find((item) => item.id === ownerless.id)?.error).toContain("Stopped");
  });
});
