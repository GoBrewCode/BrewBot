import {
  CHANNEL_ROUTINE_AUTHOR_PREFIX,
  type ChannelMessage,
  type ChannelTask,
  type ChannelTaskState,
} from "@brewbot/contracts/ipc";
import { markdownPreviewText } from "@brewbot/contracts/markdown-preview-text";
import type { AgentMessage } from "@brewbot/ui/data";
import type { WorkStep, WorkStepKind, WorkStepState } from "@brewbot/ui/features/channels/WorkThread";
import { chatSearchOpensMessage, chatSearchSnippet } from "../conversation/chat-search";

const STEP_ID = /^slpc-(dispatch|rework|qc|lead):(\d+):/u;
const HANDOFF_ID = /^slpc-(step|note):(\d+):/u;
const STEP_NAME = /^(?:QC |Lead )?#\d+ /u;
const ROUND = /^Rework round (\d+) of \d+:/mu;
const MAX_MATCHES = 5;
const ROW_ID = /^work-thread:(\d+)$/u;

const STEP_KIND: Readonly<Record<string, WorkStepKind>> = { dispatch: "work", rework: "work", qc: "qc", lead: "lead" };

const STEP_STATE = {
  queued: "queued",
  running: "running",
  waiting: "running",
  paused: "stopped",
  completed: "completed",
  failed: "failed",
  cancelled: "stopped",
} as const satisfies Record<ChannelTaskState, WorkStepState>;

interface WorkThread {
  itemId: number;
  title: string | null;
  steps: WorkStep[];
  entries: ChannelMessage[];
}

export interface WorkThreads {
  threads: ReadonlyMap<number, WorkThread>;
  main: ChannelMessage[];
  itemOf: (messageId: string) => number | undefined;
}

export function workThreadRowId(itemId: number): string {
  return `work-thread:${itemId}`;
}

function workThreadRowItem(rowId: string): number | null {
  const match = ROW_ID.exec(rowId);
  return match ? Number(match[1]) : null;
}

export function workThreadReplyTo(steps: readonly WorkStep[]): string | null {
  const newest = steps.at(-1);
  if (newest?.state === "queued" || newest?.state === "running") return newest.id;
  return (steps.findLast((step) => step.kind === "work") ?? newest)?.id ?? null;
}

function writtenByPerson(entry: ChannelMessage): boolean {
  return entry.author.kind === "member" && !entry.author.id.startsWith(CHANNEL_ROUTINE_AUTHOR_PREFIX);
}

export function asksPerson(entry: ChannelMessage): boolean {
  return entry.message.questionPrompt !== undefined && !entry.message.questionPrompt.resolution;
}

/** Splits the chat of a channel into one thread for each work item, and the messages that belong to none. */
export function channelWorkThreads(
  entries: readonly ChannelMessage[],
  tasks: readonly ChannelTask[],
  agentIds: ReadonlySet<string> | null = null,
): WorkThreads {
  const byId = new Map(tasks.map((task) => [task.id, task]));
  const rootOf = (entry: ChannelMessage): ChannelTask | undefined => {
    const own = entry.taskId === null ? undefined : byId.get(entry.taskId);
    return own
      ? (byId.get(own.rootTaskId) ?? own)
      : tasks.find((task) => task.requestMessageId === entry.id && task.parentTaskId === null);
  };
  const threads = new Map<number, WorkThread>();
  const lastStep = new Map<number, string>();
  const items = new Map<string, number>();
  const rowBefore = new Map<string, number>();
  const plain: ChannelMessage[] = [];
  const placeRow = (itemId: number, entryId: string) => {
    const previous = lastStep.get(itemId);
    if (previous !== undefined) rowBefore.delete(previous);
    lastStep.set(itemId, entryId);
    rowBefore.set(entryId, itemId);
  };
  for (const entry of entries) {
    const handoff = HANDOFF_ID.exec(entry.id);
    const handoffThread = handoff ? threads.get(Number(handoff[2])) : undefined;
    if (handoff && handoffThread) {
      if (handoff[1] === "step") {
        handoffThread.entries.push(entry);
        items.set(entry.id, handoffThread.itemId);
      } else {
        plain.push(entry);
        placeRow(handoffThread.itemId, entry.id);
      }
      continue;
    }
    const root = rootOf(entry);
    const requestId = STEP_ID.test(entry.id)
      ? entry.id
      : ([...(root?.sourceMessageIds ?? []), root?.requestMessageId ?? ""].find((id) => STEP_ID.test(id)) ?? "");
    const match = STEP_ID.exec(requestId);
    const inChat = writtenByPerson(entry) && !STEP_ID.test(entry.message.replyToMessageId ?? "");
    if (!match || inChat || asksPerson(entry)) {
      plain.push(entry);
      continue;
    }
    const itemId = Number(match[2]);
    const thread = threads.get(itemId) ?? { itemId, title: null, steps: [], entries: [] };
    threads.set(itemId, thread);
    thread.entries.push(entry);
    items.set(entry.id, itemId);
    if (entry.id === requestId && STEP_NAME.test(entry.author.name)) {
      thread.title = entry.author.name.replace(STEP_NAME, "");
    }
    if (thread.steps.some((step) => step.id === requestId)) continue;
    const round = ROUND.exec(root?.instruction ?? "")?.[1];
    const kind = STEP_KIND[match[1] ?? ""] ?? "work";
    thread.steps.push({
      id: requestId,
      kind,
      state: root ? STEP_STATE[root.state] : "queued",
      agentId: root?.ownerAgentId ?? null,
      round: round ? Number(round) : kind === "work" ? null : (thread.steps.at(-1)?.round ?? null),
    });
    placeRow(itemId, entry.id);
  }
  const isShown = (id: string | null) => agentIds === null || (id !== null && agentIds.has(id));
  const kept = new Set(plain.map((entry) => entry.id));
  const main = entries.flatMap((entry): ChannelMessage[] => {
    const itemId = rowBefore.get(entry.id);
    const shown =
      itemId !== undefined && (agentIds === null || threads.get(itemId)?.steps.some((step) => isShown(step.agentId)));
    const row = shown ? [{ ...entry, id: workThreadRowId(itemId) }] : [];
    if (!kept.has(entry.id)) return row;
    return writtenByPerson(entry) || asksPerson(entry) || isShown(entry.author.id) ? [...row, entry] : row;
  });
  return { threads, main, itemOf: (messageId) => items.get(messageId) };
}

export function channelReplyThread(
  entries: readonly ChannelMessage[],
  tasks: readonly ChannelTask[],
  rootId: string,
): ChannelMessage[] {
  const rootTaskOf = new Map(tasks.map((task) => [task.id, task.rootTaskId]));
  const ids = new Set([rootId]);
  const askedInThread = new Map<string, boolean>();
  return entries.filter((entry) => {
    const taskId = entry.taskId === null ? null : (rootTaskOf.get(entry.taskId) ?? entry.taskId);
    const asked = entry.author.kind === "member";
    const inThread =
      ids.has(entry.id) ||
      ids.has(entry.message.replyToMessageId ?? "") ||
      (!asked && taskId !== null && askedInThread.get(taskId) === true);
    if (inThread) ids.add(entry.id);
    if (asked && taskId !== null) askedInThread.set(taskId, inThread);
    return inThread;
  });
}

const REPLY_THREADS_STORAGE_KEY = "openbot:channel-reply-threads";
const MAX_REPLY_THREADS = 500;

export function readReplyThreads(): string[] {
  try {
    const saved = JSON.parse(window.localStorage.getItem(REPLY_THREADS_STORAGE_KEY) ?? "[]");
    return Array.isArray(saved) ? saved.filter((id) => typeof id === "string") : [];
  } catch {
    return [];
  }
}

export function saveReplyThread(rootId: string): string[] {
  const next = [...readReplyThreads().filter((id) => id !== rootId), rootId].slice(-MAX_REPLY_THREADS);
  window.localStorage.setItem(REPLY_THREADS_STORAGE_KEY, JSON.stringify(next));
  return next;
}

export function workThreadMatches(
  thread: Pick<WorkThread, "entries" | "steps">,
  query: string,
): { id: string; text: string }[] {
  if (!query.trim()) return [];
  const matches: { id: string; text: string }[] = [];
  for (const entry of thread.entries) {
    if (matches.length === MAX_MATCHES) break;
    if (entry.message.itemType === "commentary" || thread.steps.some((step) => step.id === entry.id)) continue;
    if (!chatSearchOpensMessage(entry.message.text, query)) continue;
    const text = chatSearchSnippet(markdownPreviewText(entry.message.text), query);
    if (text !== null) matches.push({ id: entry.id, text });
  }
  return matches;
}

export function workThreadRow(entry: ChannelMessage, row: AgentMessage): AgentMessage {
  const itemId = workThreadRowItem(entry.id);
  if (itemId === null) return row;
  return {
    id: entry.id,
    author: "agent",
    body: "",
    time: row.time,
    createdAt: entry.message.createdAt,
    kind: "action-marker",
    actionMarker: { kind: "work-thread", itemId, timestamp: entry.message.createdAt },
  };
}
