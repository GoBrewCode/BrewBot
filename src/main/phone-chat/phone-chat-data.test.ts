// @vitest-environment node
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type AgentSummary, SIGNED_OUT_CHANNEL_MEMBER_ID } from "@brewbot/contracts/ipc";
import { sourceText } from "@brewbot/i18n/source";
import { Effect } from "effect";
import { afterEach, beforeEach, expect, test } from "vitest";
import { BrewBotDatabase } from "../../backend/brewbot-database";
import { ChannelImages } from "../../backend/channels/channel-images";
import { ChannelService } from "../../backend/channels/channel-service";
import { runCauseEffect } from "../../backend/effect-boundary";
import { MailboxStore } from "../../backend/mailbox/mailbox-store";
import { createSlpcBoard, type SlpcBoardHandle } from "../../backend/slpc-board/slpc-board";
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
let board: SlpcBoardHandle;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "phone-chat-data-"));
  database = new BrewBotDatabase(root);
  await runCauseEffect(database.initialize());
  board = await Effect.runPromise(createSlpcBoard({ database, changed: () => {} }));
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
  await Effect.runPromise(board.close());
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

function phoneData(readerId: string, senderIds: string[] = []) {
  return phoneChatData(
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
    board,
  );
}

async function ownTexts(readerId: string, senderIds: string[]): Promise<string[]> {
  const data = phoneData(readerId, senderIds);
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

test("shows the work of a channel without paths of this computer, and approves only the shown revision", async () => {
  const data = phoneData("member-me");
  const target = { kind: "channel", id: CHANNEL } as const;
  const { itemId } = await Effect.runPromise(
    board.apply(
      { kind: "intake", workType: "Task", summary: "Login page", lane: "tiny", createItem: true, channelId: CHANNEL },
      "you",
    ),
  );
  if (itemId === null) throw new Error("The item was not made.");
  await Effect.runPromise(board.apply({ kind: "update", itemId, worktreePath: "/Users/me/project" }, "you"));
  await Effect.runPromise(board.apply({ kind: "assign", itemId, assignee: { agentId: "lead" } }, "you"));

  expect((await Effect.runPromise(data.page(target, null))).toApprove).toBe(1);
  const item = (await Effect.runPromise(data.work(CHANNEL)))?.[0];
  if (!item) throw new Error("The item is not shown.");
  expect(item).toMatchObject({ title: "Login page", assigneeLabel: "Lead", worktreePath: null });

  const approve = (updatedAt: string) =>
    Effect.runPromise(data.approve({ channelId: CHANNEL, items: [{ itemId, updatedAt }] }));
  expect((await approve("2020-01-01T00:00:00.000Z")).items[0]).toMatchObject({
    approved: false,
    error: sourceText("error.slpc.changed"),
  });
  expect((await approve(item.updatedAt)).items[0]).toMatchObject({ approved: true, item: { approvedBy: "you" } });
  expect((await Effect.runPromise(data.page(target, null))).toApprove).toBe(0);

  await Effect.runPromise(board.setSettings({ enabled: false }));
  expect(await Effect.runPromise(data.work(CHANNEL))).toBeNull();
  expect((await Effect.runPromise(data.page(target, null))).toApprove).toBeNull();
});
