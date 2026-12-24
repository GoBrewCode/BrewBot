import {
  CHANNEL_ROUTINE_AUTHOR_PREFIX,
  type ChannelMessage,
  type ChannelTask,
  type ChannelTaskState,
} from "@brewbot/contracts/ipc";
import type { AgentMessage } from "@brewbot/ui/data";
import type { WorkStep, WorkStepKind, WorkStepState } from "@brewbot/ui/features/channels/WorkThread";

const STEP_ID = /^slpc-(dispatch|rework|qc|lead):(\d+):/u;
const STEP_NAME = /^(?:QC |Lead )?#\d+ /u;
const ROUND = /^Rework round (\d+) of \d+:/mu;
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

function writtenByPerson(entry: ChannelMessage): boolean {
  return entry.author.kind === "member" && !entry.author.id.startsWith(CHANNEL_ROUTINE_AUTHOR_PREFIX);
}

function asksPerson(entry: ChannelMessage): boolean {
  return entry.message.questionPrompt !== undefined && !entry.message.questionPrompt.resolution;
}

/** Splits the chat of a channel into one thread for each work item, and the messages that belong to none. */
export function channelWorkThreads(
  entries: readonly ChannelMessage[],
  tasks: readonly ChannelTask[],
  agentId: string | null = null,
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
  for (const entry of entries) {
    const root = rootOf(entry);
    const requestId = STEP_ID.test(entry.id) ? entry.id : (root?.requestMessageId ?? "");
    const match = STEP_ID.exec(requestId);
    if (!match || writtenByPerson(entry) || asksPerson(entry)) {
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
    const previous = lastStep.get(itemId);
    if (previous !== undefined) rowBefore.delete(previous);
    lastStep.set(itemId, entry.id);
    rowBefore.set(entry.id, itemId);
  }
  const kept = new Set(plain.map((entry) => entry.id));
  const main = entries.flatMap((entry): ChannelMessage[] => {
    const itemId = rowBefore.get(entry.id);
    if (itemId !== undefined) {
      const shown = agentId === null || threads.get(itemId)?.steps.some((step) => step.agentId === agentId);
      return shown ? [{ ...entry, id: workThreadRowId(itemId) }] : [];
    }
    if (!kept.has(entry.id)) return [];
    return agentId === null || writtenByPerson(entry) || asksPerson(entry) || entry.author.id === agentId
      ? [entry]
      : [];
  });
  return { threads, main, itemOf: (messageId) => items.get(messageId) };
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
