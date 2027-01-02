import { leadingAddress } from "@brewbot/contracts/chat-tag-references";
import {
  type AgentApproval,
  type AgentEvent,
  type BrowserTakeoverRequest,
  type ChannelMessage,
  type CreditsHoldAction,
  channelBrowserAgent,
  type SlpcChannelRole,
  type SlpcState,
} from "@brewbot/contracts/ipc";
import { markdownPreviewText } from "@brewbot/contracts/markdown-preview-text";
import { channelLimitWaits } from "@brewbot/team-client/channel-limit-waits";
import { Button } from "@brewbot/ui";
import type { AgentMessage } from "@brewbot/ui/data";
import { WorkThreadRow } from "@brewbot/ui/features/channels/WorkThread";
import type { ChatMessageAuthor } from "@brewbot/ui/features/conversation/ChatMessageRow";
import { unloadedHistory } from "@brewbot/ui/features/conversation/ChatScrollRail";
import type { MediaApprovalControls } from "@brewbot/ui/features/conversation/MediaApprovalCard";
import { useText } from "@brewbot/ui/text";
import { createEffect, createMemo, createSignal, Show } from "solid-js";
import { agentMessagesEqual } from "../../app/app-message-projection";
import { channelAwaitingReplies } from "../conversation/awaiting-replies";
import type {
  AgentSettingsRequest,
  ConversationChannelSource,
  ConversationProps,
  PromptAnswerOptions,
  SendMessageResult,
} from "../conversation/conversation-types";
import { readerCanDeleteMessage } from "../conversation/message-delete-access";
import { speechReading } from "../speech/speech-playback";
import {
  ChannelAboveComposer,
  ChannelEmptyState,
  ChannelHeaderTitle,
  ChannelMessageWaits,
  type ChannelRoutineHost,
  ChannelSettingsPane,
} from "./ChannelConversationParts";
import { ChannelWorkThreadPane } from "./ChannelWorkThread";
import {
  activeChannelRuns,
  channelApproval,
  channelBrowserTakeover,
  channelConversationRows,
  channelMessageHasContent,
  channelWorkers,
  channelWorkingTurns,
  firstUnreadChannelMessageId,
  laterSentChannelMessageId,
  liveChannelPrompt,
  sentChannelMessageId,
  waitingChannelPrompt,
} from "./channel-conversation-rows";
import {
  asksPerson,
  channelReplyThread,
  channelWorkThreads,
  readReplyThreads,
  saveReplyThread,
  workThreadMatches,
  workThreadReplyTo,
  workThreadRowId,
} from "./channel-work-threads";
import { useChannels } from "./channels-context";

export interface ChannelConversationEnvironment {
  channelId: string;
  isOwnSender: (senderId: string) => boolean;
  memberName?: (memberId: string) => string | undefined;
  connectionReady: () => boolean;
  invitePeople?: () => (() => void) | undefined;
  routines: ChannelRoutineHost;
  approvals: () => readonly AgentApproval[];
  takeovers: () => readonly BrowserTakeoverRequest[];
  prompts: () => readonly Extract<AgentEvent, { type: "prompt" }>[];
  pausedAgentIds: () => ReadonlySet<string>;
  usageLimits?: () => Readonly<Record<string, number | null>>;
  usageLimitCardAgentId?: () => string | undefined;
  workItems?: () => ReadonlyMap<number, { title: string; state: SlpcState }>;
  roles?: () => readonly SlpcChannelRole[];
  messageFocusRequest: () => ConversationProps["messageFocusRequest"];
}

const MIN_ROWS = 20;
const MAX_OLDER_PAGES = 20;

function workResult(entries: readonly ChannelMessage[]): string {
  const answer = entries.findLast(
    (entry) => entry.author.kind === "agent" && entry.message.itemType !== "commentary" && entry.message.text.trim(),
  );
  return answer ? markdownPreviewText(answer.message.text) : "";
}

export function createChannelConversation(env: ChannelConversationEnvironment) {
  const channels = useChannels();
  const { t, format, errorDetails, sourceText } = useText();
  const channelId = env.channelId;
  const page = () => {
    const current = channels.state.page;
    return current?.channel.id === channelId ? current : null;
  };
  const summary = () => channels.state.channels.find((channel) => channel.id === channelId);
  const threads = () => summary()?.threads;
  const readOnly = () => page()?.channel.archived === true;
  const memberThreadIds = createMemo(() => new Set(threads()?.map((thread) => thread.threadId)));
  const memberAgentIds = createMemo(() => new Set(page()?.channel.members.map((member) => member.agentId)));
  const browserOwner = createMemo(() => {
    const channel = page()?.channel;
    const allowed = channel ? channelBrowserAgent(channel) : false;
    if (!channel || allowed === false) return null;
    const paused = env.pausedAgentIds();
    const owners = channel.members.flatMap((member) => {
      const threadId = threads()?.find((thread) => thread.agentId === member.agentId)?.threadId;
      return threadId && !paused.has(member.agentId) ? [{ agentId: member.agentId, threadId }] : [];
    });
    if (typeof allowed === "string") return owners.find((owner) => owner.agentId === allowed) ?? null;
    return owners.find((owner) => owner.agentId === channel.leadAgentId) ?? owners[0] ?? null;
  });
  const agentName = (agentId: string | null | undefined) => {
    const agent = channels.agents().find((candidate) => candidate.id === agentId);
    const authored = page()?.messages.find((entry) => entry.author.id === agentId);
    return agent?.name ?? authored?.author.name ?? t("chat.message.agentFallback");
  };

  const entries = createMemo(() => page()?.messages.filter(channelMessageHasContent) ?? []);
  const supervisorIds = createMemo(
    () =>
      new Set(
        (env.roles?.() ?? [])
          .filter((entry) => entry.role === "supervisor" && memberAgentIds().has(entry.agentId))
          .map((entry) => entry.agentId),
      ),
  );
  const [supervisorChosen, setSupervisorChosen] = createSignal(false);
  const supervisorOnly = () => supervisorChosen() && supervisorIds().size > 0;
  const work = createMemo(() =>
    channelWorkThreads(entries(), page()?.tasks ?? [], supervisorOnly() ? supervisorIds() : null),
  );
  const [replyThreadIds, setReplyThreadIds] = createSignal(readReplyThreads());
  const replyThread = (rootId: string) =>
    channelReplyThread(
      entries().filter((entry) => work().itemOf(entry.id) === undefined),
      page()?.tasks ?? [],
      rootId,
    );
  const replyCount = (replies: readonly ChannelMessage[]) =>
    channelConversationRows(replies, page()?.tasks ?? [], sourceText).filter(
      (row) => !row.actionMarker && row.kind !== "thinking",
    ).length;
  const replyThreads = createMemo(() => {
    const loaded = new Set(entries().map((entry) => entry.id));
    return new Map(
      replyThreadIds().flatMap((id) => {
        const replies = loaded.has(id) ? replyThread(id).filter((entry) => entry.id !== id) : [];
        return replies.length > 0 ? [[id, replies] as const] : [];
      }),
    );
  });
  const replyRoots = createMemo(
    () =>
      new Map(
        [...replyThreads()].flatMap(([rootId, replies]) =>
          replies.filter((entry) => !asksPerson(entry)).map((entry) => [entry.id, rootId] as const),
        ),
      ),
  );
  const mainEntries = createMemo(() => work().main.filter((entry) => !replyRoots().has(entry.id)));
  const threadOf = (messageId: string) => work().itemOf(messageId) ?? replyRoots().get(messageId);
  const threadRowId = (thread: number | string) => (typeof thread === "number" ? workThreadRowId(thread) : thread);
  const workTitle = (itemId: number) =>
    env.workItems?.().get(itemId)?.title ?? work().threads.get(itemId)?.title ?? null;
  let olderPages = 0;
  createEffect(
    () => {
      const cursor = page()?.olderCursor ?? null;
      return cursor !== null && work().threads.size + replyThreads().size > 0 && mainEntries().length < MIN_ROWS
        ? cursor
        : null;
    },
    (cursor) => {
      if (cursor === null || olderPages >= MAX_OLDER_PAGES) return;
      olderPages += 1;
      void channels.loadOlder();
    },
  );
  const limitWaits = createMemo(() => {
    const current = page();
    if (!current) return [];
    const cardAgentId = env.usageLimitCardAgentId?.();
    return channelLimitWaits(current, new Map(Object.entries(env.usageLimits?.() ?? {}))).filter(
      (wait) => wait.agentId !== cardAgentId,
    );
  });

  let rowsById = new Map<string, AgentMessage>();
  let drawn = false;
  const ownRow = (row: AgentMessage) =>
    row.author === "you" && row.senderMember !== undefined && env.isOwnSender(row.senderMember.id);
  const messages = createMemo((): AgentMessage[] => {
    const current = page();
    if (!current) return [];
    const next = new Map<string, AgentMessage>();
    const mappedRows = channelConversationRows(mainEntries(), current.tasks, sourceText);
    const lastKnown = mappedRows.findLastIndex((mapped) => rowsById.has(mapped.id));
    const rows = mappedRows.map((mapped, index) => {
      const known = rowsById.get(mapped.id);
      const live = known ? known.animate === true : drawn && index > lastKnown && !ownRow(mapped);
      const fresh = live ? { ...mapped, animate: true } : mapped;
      const row = known && agentMessagesEqual(known, fresh) ? known : fresh;
      next.set(row.id, row);
      return row;
    });
    rowsById = next;
    drawn = true;
    return rows;
  });
  const unreadCount = () => summary()?.unreadCount ?? 0;
  const stoppedTurns = new Set<string>();
  const workingTurns = createMemo(() => {
    const current = page();
    return current ? channelWorkingTurns({ ...current, messages: mainEntries() }, stoppedTurns) : [];
  });

  const waiting = createMemo(() => {
    const current = page();
    return current ? waitingChannelPrompt(current, threads(), env.prompts()) : null;
  });
  const prompt = createMemo((): Extract<AgentEvent, { type: "prompt" }> | undefined => {
    const found = waiting();
    if (!found) {
      const current = page();
      return current ? liveChannelPrompt(current, threads(), env.prompts()) : undefined;
    }
    const agentId = found.entry.author.id;
    return {
      type: "prompt",
      requestId: found.prompt.requestId,
      agentId,
      threadId: threads()?.find((thread) => thread.agentId === agentId)?.threadId ?? "",
      turnId: found.entry.message.turnId ?? "",
      questions: found.prompt.questions,
    };
  });
  const approval = createMemo(() => {
    const current = page();
    return current ? channelApproval(current, threads(), env.approvals()) : undefined;
  });
  const browserTakeover = createMemo(() => {
    const current = page();
    return current ? channelBrowserTakeover(current, threads(), env.takeovers()) : undefined;
  });
  const activeRuns = createMemo(() => {
    const current = page();
    return current ? activeChannelRuns(current) : [];
  });
  const replyView = createMemo(() => ({ messages: page()?.messages ?? [], tasks: page()?.tasks ?? [] }));
  const voiceAgent = createMemo(() => {
    const current = page();
    if (!current) return undefined;
    const readingId = speechReading()?.messageId;
    const reader = readingId
      ? current.messages.find((entry) => entry.id === readingId && entry.author.kind === "agent")?.author.id
      : undefined;
    const running = new Set(activeRuns());
    const worker = current.tasks.findLast((task) => running.has(task.id) && task.ownerAgentId)?.ownerAgentId;
    const speakerId = reader ?? worker ?? current.channel.leadAgentId ?? current.channel.members[0]?.agentId;
    return channels.agents().find((agent) => agent.id === speakerId);
  });

  const selected = () => channels.state.selectedId === channelId;
  const settingsOpen = () => channels.state.editing === "settings" && selected();
  const [threadItem, setThreadItem] = createSignal<number | string | null>(null);
  const [threadOpens, setThreadOpens] = createSignal(0);
  const [threadFocus, setThreadFocus] = createSignal<{ messageId: string } | null>(null);
  const openThread = (itemId: number | string, messageId?: string) => {
    setThreadItem(itemId);
    setThreadFocus(messageId === undefined ? null : { messageId });
    setThreadOpens((count) => count + 1);
  };
  let settingsNonce = 0;
  let seenThreadOpens = 0;
  const settingsRequest = createMemo<AgentSettingsRequest | null>((previous) => {
    const opens = threadOpens();
    if (!settingsOpen() && opens === seenThreadOpens) return previous ?? null;
    seenThreadOpens = opens;
    settingsNonce += 1;
    return { agentId: channelId, nonce: settingsNonce };
  });
  createEffect(settingsOpen, (requested) => {
    if (!requested) return;
    setThreadItem(null);
    channels.closeEditor();
  });
  const messageFocusRequest = createMemo<ConversationProps["messageFocusRequest"]>((previous) => {
    const request = env.messageFocusRequest();
    const thread = request ? threadOf(request.messageId) : undefined;
    if (!request || thread === undefined) return request;
    const messageId = threadRowId(thread);
    return previous?.nonce === request.nonce && previous.messageId === messageId ? previous : { ...request, messageId };
  });
  createEffect(
    () => {
      const request = env.messageFocusRequest();
      const thread = request ? threadOf(request.messageId) : undefined;
      return !request || thread === undefined ? null : { nonce: request.nonce, thread, messageId: request.messageId };
    },
    (target, previous) => {
      if (target === null) return;
      if (
        previous?.nonce === target.nonce &&
        previous.thread === target.thread &&
        previous.messageId === target.messageId
      )
        return;
      openThread(target.thread, target.messageId);
    },
  );

  async function sendMessage(
    body: string,
    attachmentDraftIds: string[],
    replyToMessageId: string | null,
    _target?: unknown,
    clientMessageId?: string,
  ): Promise<SendMessageResult> {
    if (!env.connectionReady()) return { error: t("error.kind.network") };
    if (readOnly()) return { error: t("error.backend.channelArchived") };
    const baseline = page()?.throughSequence ?? null;
    const sequenceBefore = baseline ?? 0;
    const mention = leadingAddress(body).mentions[0];
    try {
      const after = await channels.send({
        type: "send",
        operationId: clientMessageId ?? crypto.randomUUID(),
        channelId,
        text: body,
        recipientAgentId: mention?.id ?? null,
        replyToMessageId,
        attachmentDraftIds,
      });
      const messageId =
        sentChannelMessageId(after, sequenceBefore, body, env.isOwnSender) ??
        (await channels.laterSentMessage(channelId, (page) =>
          laterSentChannelMessageId(page, baseline, body, env.isOwnSender),
        ));
      return messageId ? { messageId } : { unconfirmed: true };
    } catch (error) {
      const details = errorDetails(error, t("chat.errorStatus.send"));
      return { error: details.message, reference: details.reference };
    }
  }

  const replyInThread = (itemId: number) => {
    const stepId = workThreadReplyTo(work().threads.get(itemId)?.steps ?? []);
    if (stepId === null || readOnly()) return null;
    return async (text: string): Promise<string | null> => {
      const sent = await sendMessage(text, [], stepId);
      if ("error" in sent) return sent.error ?? t("chat.send.failed");
      if ("messageId" in sent && sent.messageId) setThreadFocus({ messageId: sent.messageId });
      return null;
    };
  };

  const replyToMessage = (rootId: string) => {
    if (readOnly()) return null;
    return async (text: string): Promise<string | null> => {
      const target = replyThread(rootId).findLast((entry) => entry.author.kind === "agent")?.id ?? rootId;
      setReplyThreadIds(saveReplyThread(rootId));
      const sent = await sendMessage(text, [], target);
      if ("error" in sent) return sent.error ?? t("chat.send.failed");
      if ("messageId" in sent && sent.messageId) setThreadFocus({ messageId: sent.messageId });
      return null;
    };
  };

  async function respond(action: () => Promise<void>, options?: PromptAnswerOptions): Promise<boolean> {
    if (!env.connectionReady() || readOnly()) return false;
    let failed = false;
    const done = await channels.perform(async () => {
      try {
        await action();
      } catch (error) {
        if (!options?.onError) throw error;
        failed = true;
        options.onError(error);
      }
    });
    return done && !failed;
  }

  let rowStopping = false;
  async function stopWork() {
    if (!env.connectionReady()) return;
    for (const taskId of activeRuns()) {
      const stopped = await channels.command({
        type: "stop",
        operationId: crypto.randomUUID(),
        channelId,
        taskId,
        recipientAgentId: null,
      });
      if (!stopped) return;
    }
  }

  const author = (message: AgentMessage): ChatMessageAuthor => {
    if (message.author === "you") {
      const member = ownRow(message) ? undefined : message.senderMember;
      return member
        ? { kind: "member", name: env.memberName?.(member.id) ?? member.name, avatarSeed: member.id }
        : { kind: "you", name: t("chat.message.you") };
    }
    const id = message.senderAgentId ?? "";
    return {
      kind: "agent",
      name: agentName(id),
      agent: channels.agents().find((candidate) => candidate.id === id),
      avatarSeed: id,
    };
  };

  const source: ConversationChannelSource = {
    id: channelId,
    loading: () => selected() && channels.state.loading,
    name: () => page()?.channel.name ?? summary()?.name ?? "",
    readOnly,
    ownMessage: ownRow,
    author,
    workers: () => {
      const current = page();
      return current
        ? channelWorkers(current, channels.agents(), t("chat.activity.agentFallback"), env.pausedAgentIds())
        : [];
    },
    memberThreadIds,
    memberAgentIds,
    browserOwner,
    workingTurns,
    interactionAgentName: () => {
      const agentId = approval()?.agentId ?? browserTakeover()?.agentId ?? prompt()?.agentId;
      return agentId ? agentName(agentId) : undefined;
    },
    awaitingReplies: () => {
      const current = page();
      if (!current || current.channel.archived) return [];
      return channelAwaitingReplies({
        tasks: current.tasks,
        agents: channels.agents(),
        name: (id) => (id ? agentName(id) : t("sidebar.section.unassigned")),
      });
    },
    stopAwaitingReply: (taskId) => {
      if (rowStopping || !env.connectionReady() || readOnly()) return;
      rowStopping = true;
      void channels
        .command({ type: "stop", operationId: crypto.randomUUID(), channelId, taskId, recipientAgentId: null })
        .finally(() => {
          rowStopping = false;
        });
    },
    replyView,
    voiceAgent,
    HeaderTitle: (props) => (
      <ChannelHeaderTitle
        channelId={channelId}
        onInvitePeople={env.invitePeople?.()}
        onOpenSettings={() => {
          setThreadItem(null);
          props.onOpenSettings();
        }}
      />
    ),
    SettingsPane: (props) => (
      <Show
        when={threadItem()}
        fallback={
          <ChannelSettingsPane
            channelId={channelId}
            routines={env.routines}
            maxWidth={props.maxWidth}
            onWidthChange={props.onWidthChange}
            onClose={props.onClose}
          />
        }
      >
        {(thread) => {
          const itemId = () => {
            const id = thread();
            return typeof id === "number" ? id : null;
          };
          const item = () => work().threads.get(itemId() ?? -1);
          const threadEntries = createMemo(() => {
            const id = thread();
            return typeof id === "string" ? replyThread(id) : (item()?.entries ?? []);
          });
          const onReply = () => {
            const id = thread();
            return typeof id === "string" ? replyToMessage(id) : replyInThread(id);
          };
          return (
            <ChannelWorkThreadPane
              itemId={itemId()}
              title={workTitle(itemId() ?? -1)}
              focus={threadFocus()}
              entries={threadEntries()}
              steps={item()?.steps ?? []}
              tasks={page()?.tasks ?? []}
              agents={channels.agents()}
              author={author}
              onReply={onReply()}
              maxWidth={props.maxWidth}
              onWidthChange={props.onWidthChange}
              onClose={props.onClose}
            />
          );
        }}
      </Show>
    ),
    paneTitle: () => {
      const itemId = threadItem();
      if (typeof itemId === "string") return t("chat.reference.kind.thread");
      return itemId === null ? undefined : `#${itemId} ${workTitle(itemId) ?? ""}`.trim();
    },
    openMessageThread: (messageId) => openThread(messageId),
    onPaneClosed: () => setThreadItem(null),
    WorkThread: (props) => {
      const matches = createMemo(() => {
        const thread = work().threads.get(props.itemId);
        return thread ? workThreadMatches(thread, props.searchQuery) : [];
      });
      return (
        <Show when={work().threads.get(props.itemId)}>
          {(thread) => (
            <Show when={thread().steps.at(-1)}>
              {(step) => (
                <WorkThreadRow
                  matches={matches()}
                  itemId={props.itemId}
                  title={workTitle(props.itemId)}
                  state={env.workItems?.().get(props.itemId)?.state}
                  step={step()}
                  result={workResult(thread().entries)}
                  open={threadItem() === props.itemId}
                  agents={channels.agents()}
                  onOpen={() => openThread(props.itemId, matches()[0]?.id)}
                />
              )}
            </Show>
          )}
        </Show>
      );
    },
    AboveComposer: () => <ChannelAboveComposer channelId={channelId} limitWaits={limitWaits} />,
    MessageStatus: (props) => (
      <>
        <ChannelMessageWaits
          channelId={channelId}
          messageId={props.messageId}
          readOnly={readOnly}
          limitWaits={limitWaits}
        />
        <Show when={replyThreads().get(props.messageId)}>
          {(replies) => (
            <Button type="button" variant="ghost" size="sm" onClick={() => openThread(props.messageId)}>
              {t("chat.marker.openRoutineThread")} ({format.number(replyCount(replies()))})
            </Button>
          )}
        </Show>
      </>
    ),
    EmptyState: () => <ChannelEmptyState channelId={channelId} />,
  };

  const deleteMessage = (messageId: string) => channels.deleteMessage(channelId, messageId);
  const canDeleteMessage = (message: AgentMessage) =>
    !readOnly() &&
    readerCanDeleteMessage(message, { deleteAny: channels.deletesAnyMessage(), isOwnSender: env.isOwnSender });

  return {
    source,
    loaded: () => page() !== null,
    messages,
    unreadCount,
    firstUnreadMessageId: () => {
      const messageId = firstUnreadChannelMessageId(entries(), unreadCount(), env.isOwnSender);
      const thread = messageId === null ? undefined : threadOf(messageId);
      return thread === undefined ? messageId : threadRowId(thread);
    },
    messageFocusRequest,
    hasSupervisor: () => supervisorIds().size > 0,
    supervisorOnly,
    showSupervisorOnly: setSupervisorChosen,
    hasOlder: () => Boolean(page()?.olderCursor),
    unloadedHistory: () => unloadedHistory(page()),
    mentionAgents: () => {
      const members = memberAgentIds();
      return channels.agents().filter((agent) => members.has(agent.id));
    },
    activeTurnId: () => activeRuns()[0] ?? null,
    prompt,
    promptUiBlock: () => waiting()?.entry.message.uiBlock,
    approval,
    browserTakeover,
    settingsRequest,
    onSendMessage: sendMessage,
    onMarkRead: async () => {
      const current = page();
      if (!current || !env.connectionReady()) return;
      await channels.command({
        type: "read",
        channelId,
        throughSequence: current.throughSequence,
        operationId: crypto.randomUUID(),
      });
    },
    onLoadOlder: () => void channels.loadOlder(),
    onAnswerPrompt: (answers: Record<string, string[]>, options?: PromptAnswerOptions) => {
      const requestId = prompt()?.requestId;
      if (requestId === undefined) return Promise.resolve(false);
      return respond(() => channels.port().agent.respondToPrompt({ requestId, answers }), options);
    },
    onRespondToApproval: (decision: "accept" | "decline") => {
      const requestId = approval()?.requestId;
      if (requestId === undefined) return Promise.resolve(false);
      return respond(() => channels.port().agent.respondToApproval({ requestId, decision }));
    },
    mediaApproval: {
      read: (item) => {
        const read = channels.port().agent.readMediaApproval;
        return read
          ? read({ agentId: item.agentId, requestId: item.requestId })
          : Promise.resolve({ media: null, hold: null });
      },
      allow: (item, choice) => {
        const respondToMedia = channels.port().agent.respondToMediaApproval;
        if (!respondToMedia) return Promise.resolve(false);
        return respond(() => respondToMedia({ agentId: item.agentId, requestId: item.requestId, choice }));
      },
    } satisfies MediaApprovalControls,
    creditsHold: {
      respond: (item: AgentApproval, action: CreditsHoldAction) => {
        const respondToHold = channels.port().agent.respondToCreditsHold;
        if (!respondToHold) return Promise.resolve(null);
        return respondToHold({ agentId: item.agentId, requestId: item.requestId, action });
      },
      setMuted: async (muted: boolean) => {
        await channels.port().agent.setCreditsAskMuted?.({ muted });
      },
    },
    onRespondToBrowserTakeover: (decision: "complete" | "cancel") => {
      const requestId = browserTakeover()?.requestId;
      if (requestId === undefined) return Promise.resolve(false);
      return respond(() => channels.port().agent.respondToBrowserTakeover({ requestId, decision }));
    },
    onStop: () => void stopWork(),
    deleteMessageAction: () => (channels.messageDeletionSupported() ? deleteMessage : undefined),
    canDeleteMessage,
  };
}
