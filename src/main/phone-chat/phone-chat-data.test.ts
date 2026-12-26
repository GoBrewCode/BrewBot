// @vitest-environment node
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type AgentSummary, SIGNED_OUT_CHANNEL_MEMBER_ID } from "@brewbot/contracts/ipc";
import { Effect } from "effect";
import { afterEach, beforeEach, expect, test } from "vitest";
import { BrewBotDatabase } from "../../backend/brewbot-database";
import { ChannelImages } from "../../backend/channels/channel-images";
import { ChannelService } from "../../backend/channels/channel-service";
import { runCauseEffect } from "../../backend/effect-boundary";
import { MailboxStore } from "../../backend/mailbox/mailbox-store";
import { phoneChatData } from "./phone-chat-data";

const CHANNEL = "phone-channel";
const LEAD: AgentSummary = {
  id: "lead",
  provider: "codex",
  name: "Lead",
  title: "Lead",
  description: "",
  notifications: true,
  model: "gpt-5.6-luna",
  reasoningEffort: "medium",
  threadId: "thread-lead",
  workspacePath: "/tmp/lead",
  preview: "",
  updatedAt: "2026-12-26T10:00:00.000Z",
  avatarSeed: "lead",
  avatarHue: null,
  avatarUrl: null,
};

let root: string;
let database: BrewBotDatabase;
let channels: ChannelService;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "phone-chat-data-"));
  database = new BrewBotDatabase(root);
  await runCauseEffect(database.initialize());
  channels = new ChannelService(
    database,
    new MailboxStore(root, join(root, "shared"), database),
    new ChannelImages(join(root, "images")),
    {
      agents: () => [LEAD],
      generate: () => Effect.die(new Error("no model in tests")),
      schedule: () => {},
      interrupt: () => Effect.void,
      busy: () => false,
      changed: () => {},
      error: () => {},
    },
  );
  const draft = { name: "Team", title: "Team", instructions: "", members: [{ agentId: "lead" }], leadAgentId: "lead" };
  await Effect.runPromise(
    channels.command(
      { type: "save", operationId: "create-channel", channelId: CHANNEL, draft },
      { id: SIGNED_OUT_CHANNEL_MEMBER_ID, name: "You" },
    ),
  );
});

afterEach(async () => {
  database.close();
  await rm(root, { recursive: true, force: true });
});

async function send(authorId: string): Promise<void> {
  await Effect.runPromise(
    channels.command(
      {
        type: "send",
        operationId: `send-${authorId}`,
        channelId: CHANNEL,
        text: authorId,
        recipientAgentId: "lead",
        replyToMessageId: null,
        attachmentDraftIds: [],
      },
      { id: authorId, name: authorId },
    ),
  );
}

async function ownTexts(readerId: string, senderIds: string[]): Promise<string[]> {
  const data = phoneChatData(
    {
      channels,
      listAgents: () => [LEAD],
      workingAgents: () => [],
      listConversationReads: () => ({}),
      getLocalAttention: () => ({ prompts: [], approvals: [], browserTakeovers: [] }),
      sendMessage: () => Effect.die(new Error("not used")),
    },
    {
      channelActor: () => ({ id: readerId, name: "You" }),
      conversationSender: () => undefined,
      signedInMessageSenderIds: () => senderIds,
      readAgentConversationPage: () => Effect.die(new Error("not used")),
      markAgentConversationRead: () => Effect.die(new Error("not used")),
    },
  );
  const page = await Effect.runPromise(data.page({ kind: "channel", id: CHANNEL }, null));
  return page.messages.filter((message) => message.mine).map((message) => message.text);
}

test("shows the messages from before the sign-in and before the membership as the reader's own", async () => {
  for (const id of [SIGNED_OUT_CHANNEL_MEMBER_ID, "local-user:me", "member-me", "member-other"]) await send(id);
  expect(await ownTexts("member-me", ["member-me", "local-user:me"])).toEqual([
    SIGNED_OUT_CHANNEL_MEMBER_ID,
    "local-user:me",
    "member-me",
  ]);
  expect(await ownTexts(SIGNED_OUT_CHANNEL_MEMBER_ID, [])).toEqual([SIGNED_OUT_CHANNEL_MEMBER_ID]);
});
