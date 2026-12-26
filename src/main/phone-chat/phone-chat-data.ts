import { randomUUID } from "node:crypto";
import { expandChatTagReferences } from "@brewbot/contracts/chat-tag-references";
import { type ConversationMessage, isAgentAnswer, SIGNED_OUT_CHANNEL_MEMBER_ID } from "@brewbot/contracts/ipc";
import { markdownPlainText } from "@brewbot/contracts/markdown-preview-text";
import type { PhoneChatMessage, PhoneChatPage, PhoneChatSummary, PhoneChatTarget } from "@brewbot/contracts/phone-chat";
import { Effect } from "effect";
import type { AgentService } from "../../backend/agent-service";
import type { HostService } from "../host/host-service";

const PAGE_SIZE = 50;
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

export function phoneChatData(agents: PhoneChatAgents, host: PhoneChatHost): PhoneChatData {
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
    const page = yield* host.readAgentConversationPage(
      agentId,
      before === null ? { type: "latest" } : { type: "before", cursor: before },
      PAGE_SIZE,
    );
    const agent = shownAgents().find((item) => item.id === agentId);
    const name = agent?.name ?? "";
    return {
      name,
      messages: page.messages
        .filter(shownMessage)
        .map((message) =>
          phoneMessage(
            message.id,
            message,
            message.author === "user" ? (message.senderMember?.name ?? "") : name,
            message.author === "user",
          ),
        ),
      olderCursor: page.pageInfo.olderCursor,
      readThrough: page.messages.at(-1)?.id ?? null,
      working: page.activeTurnId !== null,
      waitsForComputer: waitsForComputer(agentId),
      members: [],
    };
  });

  const channelPage = (channelId: string, before: string | null): PhoneChatPage => {
    const { store } = agents.channels;
    const page = store.pageWithoutExtent(channelId, before === null ? undefined : Number(before), PAGE_SIZE);
    const ownIds = new Set([SIGNED_OUT_CHANNEL_MEMBER_ID, ...host.signedInMessageSenderIds()]);
    const members = new Set(page.channel.members.map((member) => member.agentId));
    return {
      name: page.channel.name,
      messages: page.messages
        .filter((entry) => !entry.superseded)
        .filter((entry) => (entry.author.kind === "agent" ? shownMessage(entry.message) : hasContent(entry.message)))
        .map((entry) =>
          phoneMessage(
            entry.id,
            entry.message,
            entry.author.name,
            entry.author.kind === "member" && ownIds.has(entry.author.id),
          ),
        ),
      olderCursor: page.olderCursor === null ? null : String(page.olderCursor),
      readThrough: String(page.throughSequence),
      working: page.tasks.some((task) => task.state === "running" || task.state === "queued"),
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
      kind === "agent" ? agentPage(id, before) : Effect.sync(() => channelPage(id, before)),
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
