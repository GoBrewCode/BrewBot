import { randomUUID } from "node:crypto";
import { expandChatTagReferences } from "@brewbot/contracts/chat-tag-references";
import {
  type ChannelMessage,
  type ChannelTask,
  type ConversationMessage,
  isAgentAnswer,
  SIGNED_OUT_CHANNEL_MEMBER_ID,
  type SlpcApproveInput,
  type SlpcApproveResult,
  type SlpcListItem,
} from "@brewbot/contracts/ipc";
import { markdownPlainText } from "@brewbot/contracts/markdown-preview-text";
import type { PhoneChatMessage, PhoneChatPage, PhoneChatSummary, PhoneChatTarget } from "@brewbot/contracts/phone-chat";
import { Effect } from "effect";
import type { AgentService } from "../../backend/agent-service";
import type { SlpcBoardError, SlpcBoardOperations } from "../../backend/slpc-board/slpc-board-handle";
import type { HostService } from "../host/host-service";
import { SLPC_LOCAL_ACTOR } from "../ipc/slpc-board-inputs";

const PAGE_SIZE = 50;
const PAGE_READ_LIMIT = 500;
const PREVIEW_LENGTH = 160;

export interface PhoneChatSend extends PhoneChatTarget {
  text: string;
  messageId: string;
}

export interface PhoneChatData {
  chats: () => PhoneChatSummary[];
  has: (target: PhoneChatTarget) => boolean;
  page: (target: PhoneChatTarget, before: string | null) => Effect.Effect<PhoneChatPage, { readonly cause: unknown }>;
  read: (target: PhoneChatTarget, through: string) => Effect.Effect<unknown, { readonly cause: unknown }>;
  send: (input: PhoneChatSend) => Effect.Effect<unknown, { readonly cause: unknown }>;
  work: (channelId: string) => Effect.Effect<SlpcListItem[] | null, SlpcBoardError>;
  approve: (input: SlpcApproveInput) => Effect.Effect<SlpcApproveResult, SlpcBoardError>;
}

type PhoneChatAgents = Pick<
  AgentService,
  "listAgents" | "workingAgents" | "listConversationReads" | "getLocalAttention" | "sendMessage" | "channels"
>;
type PhoneChatHost = Pick<
  HostService,
  | "channelActor"
  | "conversationSender"
  | "signedInMessageSenderIds"
  | "readAgentConversationPage"
  | "markAgentConversationRead"
>;

type PhoneChatBoard = Pick<SlpcBoardOperations, "settings" | "items" | "approve">;

export function phoneChatData(agents: PhoneChatAgents, host: PhoneChatHost, board: PhoneChatBoard): PhoneChatData {
  const shownAgents = () => agents.listAgents().filter((agent) => !agent.hiddenAt);
  const shownChannels = () => agents.channels.store.list(host.channelActor().id, true).filter((item) => !item.archived);
  const waitsForComputer = (agentId: string) => {
    const waiting = agents.getLocalAttention(agentId);
    return waiting.prompts.length + waiting.approvals.length + waiting.browserTakeovers.length > 0;
  };

  const chats = (): PhoneChatSummary[] => {
    const reads = agents.listConversationReads(host.channelActor().id);
    const working = new Set(agents.workingAgents().map((agent) => agent.id));
    const agentChats = shownAgents().map(
      (agent): PhoneChatSummary => ({
        kind: "agent",
        id: agent.id,
        name: agent.name,
        preview: preview(agent.preview),
        at: agent.updatedAt,
        unread: reads[agent.id]?.unreadCount ?? 0,
        working: working.has(agent.id),
        face: { seed: agent.avatarSeed, hue: agent.avatarHue },
      }),
    );
    const channelChats = shownChannels().map(
      (channel): PhoneChatSummary => ({
        kind: "channel",
        id: channel.id,
        name: channel.name,
        preview: channel.lastMessage
          ? preview(`${channel.lastMessage.authorName}: ${channel.lastMessage.text}`)
          : preview(""),
        at: channel.lastMessage?.at ?? channel.createdAt,
        unread: channel.unreadCount,
        working: channel.activeTasks > 0,
        face: null,
      }),
    );
    return [...channelChats, ...agentChats].sort((left, right) => timeOf(right.at) - timeOf(left.at));
  };

  const agentPage = Effect.fn("PhoneChatData.agentPage")(function* (agentId: string, before: string | null) {
    const pages: ConversationMessage[][] = [];
    let cursor: string | null = before;
    let readThrough: string | null = null;
    let olderCursor: string | null = null;
    let working = false;
    let read = 0;
    let count = 0;
    for (; count < PAGE_SIZE && read < PAGE_READ_LIMIT; ) {
      const page = yield* host.readAgentConversationPage(
        agentId,
        cursor === null ? { type: "latest" } : { type: "before", cursor },
        Math.min(PAGE_SIZE, PAGE_READ_LIMIT - read),
      );
      if (page.messages.length === 0) break;
      read += page.messages.length;
      if (pages.length === 0) {
        working = page.activeTurnId !== null;
        readThrough = page.messages.at(-1)?.id ?? null;
      }
      const visible = page.messages.filter(shownMessage);
      const room = PAGE_SIZE - count;
      if (visible.length > room) {
        const kept = visible.slice(-room);
        pages.unshift(kept);
        olderCursor = kept[0]?.id ?? null;
        break;
      }
      pages.unshift(visible);
      count += visible.length;
      olderCursor = page.pageInfo.olderCursor;
      if (olderCursor === null) break;
      cursor = olderCursor;
    }
    const agent = shownAgents().find((item) => item.id === agentId);
    const name = agent?.name ?? "";
    return {
      name,
      messages: pages
        .flat()
        .slice(-PAGE_SIZE)
        .map((message) =>
          phoneMessage(
            message.id,
            message,
            message.author === "user" ? (message.senderMember?.name ?? "") : name,
            message.author === "user",
          ),
        ),
      olderCursor,
      readThrough,
      working,
      waitsForComputer: waitsForComputer(agentId),
      members: [],
      toApprove: null,
    };
  });

  const work = Effect.fn("PhoneChatData.work")(function* (channelId: string) {
    if (!(yield* board.settings()).enabled) return null;
    const names = new Map(agents.listAgents().map((agent) => [agent.id, agent.name]));
    const items: SlpcListItem[] = [];
    for (let page = 1; ; page += 1) {
      const next = yield* board.items({ filter: { channelId }, page });
      items.push(...next.items);
      if (next.items.length === 0 || items.length >= next.total) break;
    }
    return items
      .filter((item) => item.state !== "Removed")
      .map((item) => ({
        ...item,
        assigneeLabel: names.get(item.assigneeAgentId ?? "") ?? item.assigneeLabel,
        worktreePath: null,
        worktreeBranch: null,
        specPath: null,
      }));
  });

  const toApprove = Effect.fn("PhoneChatData.toApprove")(function* (channelId: string) {
    if (!(yield* board.settings()).enabled) return null;
    return (yield* board.items({ filter: { channelId, approval: "pending" } })).total;
  });

  const channelPage = (channelId: string, before: string | null): Omit<PhoneChatPage, "toApprove"> => {
    const { store } = agents.channels;
    const ownIds = new Set([SIGNED_OUT_CHANNEL_MEMBER_ID, ...host.signedInMessageSenderIds()]);
    let cursor: number | null = before === null ? null : Number(before);
    const pages: ChannelMessage[][] = [];
    let readThrough: string | null = null;
    let olderCursor: number | null = null;
    let tasks: ChannelTask[] = [];
    let channel = store.get(channelId);
    let read = 0;
    let count = 0;
    for (; count < PAGE_SIZE && read < PAGE_READ_LIMIT; ) {
      const page = store.pageWithoutExtent(
        channelId,
        cursor === null ? undefined : cursor,
        Math.min(PAGE_SIZE, PAGE_READ_LIMIT - read),
      );
      channel = page.channel;
      tasks = page.tasks;
      read += page.messages.length;
      readThrough ??= String(page.throughSequence);
      const visible = page.messages
        .filter((entry) => !entry.superseded)
        .filter((entry) => (entry.author.kind === "agent" ? shownMessage(entry.message) : hasContent(entry.message)));
      const room = PAGE_SIZE - count;
      if (visible.length > room) {
        const kept = visible.slice(-room);
        pages.unshift(kept);
        olderCursor = kept[0]?.sequence ?? null;
        break;
      }
      pages.unshift(visible);
      count += visible.length;
      olderCursor = page.olderCursor;
      if (olderCursor === null) break;
      cursor = olderCursor;
    }
    const members = new Set(channel.members.map((member) => member.agentId));
    return {
      name: channel.name,
      messages: pages
        .flat()
        .slice(-PAGE_SIZE)
        .map((entry) =>
          phoneMessage(
            entry.id,
            entry.message,
            entry.author.name,
            entry.author.kind === "member" && ownIds.has(entry.author.id),
          ),
        ),
      olderCursor: olderCursor === null ? null : String(olderCursor),
      readThrough,
      working: tasks.some((task) => task.state === "running" || task.state === "queued"),
      waitsForComputer: [...members].some(waitsForComputer),
      members: agents.listAgents().flatMap((agent) => (members.has(agent.id) ? [agent.name] : [])),
    };
  };

  return {
    chats,
    has: ({ kind, id }) =>
      kind === "agent"
        ? shownAgents().some((agent) => agent.id === id)
        : shownChannels().some((channel) => channel.id === id),
    page: ({ kind, id }, before) =>
      kind === "agent"
        ? agentPage(id, before)
        : toApprove(id).pipe(
            Effect.map((count) => ({ ...channelPage(id, before), toApprove: count })),
            Effect.mapError((cause) => ({ cause })),
          ),
    read: ({ kind, id }, through) =>
      kind === "agent"
        ? host.markAgentConversationRead({ agentId: id, throughMessageId: through })
        : agents.channels.command(
            { type: "read", operationId: randomUUID(), channelId: id, throughSequence: Number(through) },
            host.channelActor(),
          ),
    send: ({ kind, id, text, messageId }) =>
      kind === "agent"
        ? agents.sendMessage({ agentId: id, text, clientMessageId: messageId }, host.conversationSender())
        : agents.channels.command(
            {
              type: "send",
              operationId: messageId,
              channelId: id,
              text,
              recipientAgentId: null,
              replyToMessageId: null,
              attachmentDraftIds: [],
            },
            host.channelActor(),
          ),
    work,
    approve: (input) => board.approve(input, SLPC_LOCAL_ACTOR),
  };
}

function shownMessage(message: ConversationMessage): boolean {
  if (message.author === "user") return hasContent(message);
  return isAgentAnswer(message) || message.itemType === "question_prompt" || Boolean(message.attachments?.length);
}

function hasContent(message: ConversationMessage): boolean {
  return Boolean(message.text.trim() || message.attachments?.length);
}

function phoneMessage(id: string, message: ConversationMessage, author: string, mine: boolean): PhoneChatMessage {
  const questions = message.questionPrompt?.questions.map((item) => item.question).join("\n\n");
  return {
    id,
    author,
    mine,
    text: expandChatTagReferences(message.text.trim() || (questions ?? "")),
    at: message.createdAt,
    files: message.attachments?.length ?? 0,
    streaming: message.status === "streaming",
    failed: message.status === "failed",
  };
}

function preview(text: string): string {
  return markdownPlainText(expandChatTagReferences(text)).replaceAll(/\s+/gu, " ").trim().slice(0, PREVIEW_LENGTH);
}

function timeOf(value: string | null): number {
  return value ? Date.parse(value) || 0 : 0;
}
