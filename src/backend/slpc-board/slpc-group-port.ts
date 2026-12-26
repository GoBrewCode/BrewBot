import { INPUT_LIMITS } from "@brewbot/contracts/input-limits";
import type { ChannelTaskState } from "@brewbot/contracts/ipc";
import { Effect } from "effect";
import { CHANNEL_REPLY_ID_PREFIX } from "../channels/channel-replies";
import type { ChannelActor, ChannelService } from "../channels/channel-service";
import { channelResultId } from "../channels/channel-service";

type SlpcGroupTaskState = ChannelTaskState;

interface SlpcGroupMember {
  readonly agentId: string;
  readonly name: string;
}

export interface SlpcGroup {
  readonly id: string;
  readonly name: string;
  readonly leadAgentId: string | null;
  readonly members: readonly SlpcGroupMember[];
  readonly archived: boolean;
}

export interface SlpcGroupTask {
  readonly id: string;
  readonly state: SlpcGroupTaskState;
  readonly error: string | null;
}

export interface SlpcGroupRequest {
  readonly operationId: string;
  readonly requestMessageId: string;
  readonly name: string;
  readonly text: string;
  readonly recipientAgentId: string | null;
}

export interface SlpcGroupNote {
  readonly id: string;
  readonly fromAgentId: string | null;
  readonly text: string;
}

interface SlpcGroupResult {
  readonly taskId: string;
  readonly text: string;
}

export interface SlpcGroupTurn {
  readonly agentId: string;
  readonly turnId: string;
}

export interface SlpcGroupPort {
  group(channelId: string): SlpcGroup | null;
  taskForRequest(channelId: string, requestMessageId: string): SlpcGroupTask | null;
  task(channelId: string, taskId: string): SlpcGroupTask | null;
  interruptedTask(channelId: string, taskId: string): string | null;
  turns(channelId: string, taskIds: readonly string[]): readonly SlpcGroupTurn[];
  tasks(channelId: string): ReadonlyMap<string, SlpcGroupTask>;
  answer(channelId: string, taskId: string): string | null;
  open(channelId: string, request: SlpcGroupRequest): Effect.Effect<void, unknown>;
  stop(channelId: string, taskId: string, operationId: string): Effect.Effect<void, unknown>;
  cancel(channelId: string, taskId: string, operationId: string): Effect.Effect<void, unknown>;
  say(
    channelId: string,
    operationId: string,
    text: string,
    recipientAgentId: string,
    sender?: ChannelActor,
  ): Effect.Effect<void, unknown>;
  tag(agentId: string): string;
  personName(): string;
  resultAfterPerson(channelId: string, agentId: string, time: string): SlpcGroupResult | null;
  note(channelId: string, note: SlpcGroupNote): Effect.Effect<void, unknown>;
}

const ANSWER_MESSAGES = 50;
const SLPC_ROUTINE_ID = "slpc";
const SLPC_ROUTINE_NAME = "Harness";
const HARNESS_AUTHOR = { id: "harness", name: SLPC_ROUTINE_NAME };

function familyOf(tasks: readonly { id: string; parentTaskId: string | null }[], taskIds: readonly string[]) {
  const family = new Set(taskIds);
  for (let grew = true; grew; ) {
    grew = false;
    for (const task of tasks) {
      if (task.parentTaskId !== null && family.has(task.parentTaskId) && !family.has(task.id)) {
        family.add(task.id);
        grew = true;
      }
    }
  }
  return family;
}

export function slpcGroupPort(channels: ChannelService, person: () => ChannelActor): SlpcGroupPort {
  const system: ChannelActor = { id: `routine:${SLPC_ROUTINE_ID}`, name: SLPC_ROUTINE_NAME };
  const tasksOf = (channelId: string) => channels.store.tasks(channelId).filter((task) => task.parentTaskId === null);
  const toTask = (task: { id: string; state: ChannelTaskState; error: string | null }): SlpcGroupTask => ({
    id: task.id,
    state: task.state,
    error: task.error,
  });
  return {
    group(channelId) {
      if (!channels.store.exists(channelId)) return null;
      const channel = channels.store.get(channelId);
      const names = new Map(
        channels
          .handoffTargets(channel.archived)
          .filter((target) => target.id === channelId)
          .flatMap((target) => target.members.map((member) => [member.agentId, member.name] as const)),
      );
      return {
        id: channelId,
        name: channel.name,
        leadAgentId: channel.leadAgentId,
        members: channel.members.map((member) => ({
          agentId: member.agentId,
          name: names.get(member.agentId) ?? member.agentId,
        })),
        archived: channels.store.archivedIds().has(channelId),
      };
    },
    taskForRequest(channelId, requestMessageId) {
      const task = tasksOf(channelId).find((item) => item.sourceMessageIds.includes(requestMessageId));
      return task ? toTask(task) : null;
    },
    task(channelId, taskId) {
      const task = tasksOf(channelId).find((item) => item.id === taskId);
      return task ? toTask(task) : null;
    },
    interruptedTask(channelId, taskId) {
      if (channels.store.tasksInStates(channelId, ["paused"]).length === 0) return null;
      if (channels.store.archivedIds().has(channelId)) return null;
      const all = channels.store.tasks(channelId);
      if (all.some((task) => task.id === taskId && task.state === "paused")) return taskId;
      const family = familyOf(all, [taskId]);
      return all.find((task) => task.id !== taskId && family.has(task.id) && task.state === "paused")?.id ?? null;
    },
    turns(channelId, taskIds) {
      const family = familyOf(channels.store.tasks(channelId), taskIds);
      const seen = new Set<string>();
      const turns: SlpcGroupTurn[] = [];
      for (const assignment of channels.store.assignments(channelId)) {
        if (!family.has(assignment.taskId) || assignment.turnId === null) continue;
        const key = `${assignment.agentId}\n${assignment.turnId}`;
        if (seen.has(key)) continue;
        seen.add(key);
        turns.push({ agentId: assignment.agentId, turnId: assignment.turnId });
      }
      return turns;
    },
    tasks(channelId) {
      return new Map(tasksOf(channelId).map((task) => [task.id, toTask(task)]));
    },
    answer(channelId, taskId) {
      const [latest] = channels.store
        .assignments(channelId)
        .filter((assignment) => assignment.taskId === taskId)
        .sort((left, right) => right.taskRevision - left.taskRevision);
      const result = latest ? channels.store.message(channelId, channelResultId(latest)) : null;
      if (result && !result.superseded && result.message.text.trim()) return result.message.text.trim();
      const written = channels.store
        .messages(channelId, undefined, ANSWER_MESSAGES)
        .findLast(
          (entry) =>
            entry.taskId === taskId &&
            entry.message.turnId === latest?.turnId &&
            entry.message.author === "assistant" &&
            entry.message.itemType !== "commentary" &&
            !entry.id.startsWith(CHANNEL_REPLY_ID_PREFIX) &&
            !entry.superseded,
        );
      return written?.message.text.trim() || null;
    },
    open(channelId, request) {
      return channels
        .command(
          {
            type: "request",
            operationId: request.operationId,
            channelId,
            text: request.text,
            recipientAgentId: request.recipientAgentId,
            requestMessageId: request.requestMessageId,
            origin: {
              kind: "routine",
              routineId: SLPC_ROUTINE_ID,
              routineName: request.name.slice(0, INPUT_LIMITS.routineName).replace(/[\uD800-\uDBFF]$/, ""),
              runId: request.operationId,
            },
          },
          system,
        )
        .pipe(Effect.asVoid);
    },
    stop(channelId, taskId, operationId) {
      return channels
        .command({ type: "stop", operationId, channelId, taskId, recipientAgentId: null }, system)
        .pipe(Effect.asVoid);
    },
    cancel(channelId, taskId, operationId) {
      return channels
        .command({ type: "cancel", operationId, channelId, taskId, recipientAgentId: null }, system)
        .pipe(Effect.asVoid);
    },
    tag: (agentId) => channels.tag(agentId),
    personName: () => person().name,
    resultAfterPerson(channelId, agentId, time) {
      const recent = channels.store
        .messages(channelId, undefined, ANSWER_MESSAGES)
        .filter((entry) => entry.message.createdAt > time);
      const asked = recent.findIndex((entry) => entry.author.kind === "member" && entry.author.id !== system.id);
      const result = recent.findLast(
        (entry, index) =>
          asked >= 0 && index > asked && entry.author.id === agentId && entry.id.startsWith("channel-result-"),
      );
      if (!result?.taskId || result.superseded) return null;
      return { taskId: result.taskId, text: result.message.text };
    },
    note(channelId, note) {
      return channels
        .postNote({
          operationId: note.id,
          messageId: note.id,
          channelId,
          author: note.fromAgentId === null ? HARNESS_AUTHOR : channels.agentActorOf(note.fromAgentId),
          agent: note.fromAgentId !== null,
          text: note.text,
        })
        .pipe(Effect.asVoid);
    },
    say(channelId, operationId, text, recipientAgentId, sender = person()) {
      return channels
        .command(
          {
            type: "send",
            operationId,
            channelId,
            text,
            recipientAgentId,
            replyToMessageId: null,
            attachmentDraftIds: [],
          },
          sender,
        )
        .pipe(Effect.asVoid);
    },
  };
}
