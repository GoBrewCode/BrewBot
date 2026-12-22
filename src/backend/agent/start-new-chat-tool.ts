import { INPUT_LIMITS } from "@brewbot/contracts/input-limits";
import type { AgentSummary } from "@brewbot/contracts/ipc";
import { Effect } from "effect";
import { z } from "zod";
import type { DynamicToolCallParams } from "../protocol";
import { type BrewBotToolResponse, brewBotToolFailure, brewBotToolResult } from "./routine-tools";
import { unknownAgentMessage } from "./unknown-agent";

export const startNewChatToolSchema = z.object({
  agentId: z.string().trim().min(1).max(INPUT_LIMITS.identifier).optional(),
});

export type NewChatStart = "started" | "waiting" | "failed";

export interface StartNewChatToolOptions {
  senderAgentId: string;
  inOwnChat: boolean;
  reachableAgents: readonly AgentSummary[];
  allowed(agent: AgentSummary): boolean;
  requestOwn(): void;
  startFor(agentId: string): Effect.Effect<NewChatStart>;
}

export const handleStartNewChatTool = Effect.fn("StartNewChatTool.handle")(function* (
  params: DynamicToolCallParams,
  options: StartNewChatToolOptions,
) {
  const { agentId } = startNewChatToolSchema.parse(params.arguments ?? {}, { reportInput: true });
  const targetId = agentId ?? options.senderAgentId;
  const target = options.reachableAgents.find((agent) => agent.id === targetId);
  if (targetId !== options.senderAgentId) {
    if (!target) return brewBotToolFailure(unknownAgentMessage(targetId, options.reachableAgents));
    return yield* startTeammateNewChat(target, options);
  }
  if (!target || !options.allowed(target))
    return brewBotToolFailure(
      "The user has not allowed you to start a new chat. Ask the user to allow it in your settings, or to start a new chat there.",
    );
  if (!options.inOwnChat)
    return brewBotToolFailure("You can start a new chat only from your own chat, not from a task or a channel.");
  options.requestOwn();
  return brewBotToolResult({
    status: "requested",
    note: "The new chat starts when this turn ends, your background subagents and commands finish, and your queue is empty. A queued message that runs first ends the request. When only routine runs wait and no background work runs, the new chat starts before them; otherwise a routine run also ends the request. Finish your answer now.",
  });
});

const startTeammateNewChat = Effect.fn("StartNewChatTool.teammate")(function* (
  target: AgentSummary,
  options: StartNewChatToolOptions,
): Effect.fn.Return<BrewBotToolResponse> {
  const name = JSON.stringify(target.name);
  if (!options.allowed(target))
    return brewBotToolFailure(
      `${name} does not allow other agents to start a new chat for it. Ask the user to turn on "Agent starts new chats" in its settings, or to start a new chat there.`,
    );
  const outcome = yield* options.startFor(target.id);
  if (outcome === "failed") return brewBotToolFailure(`BrewBot could not start a new chat for ${name}. Tell the user.`);
  if (outcome === "started")
    return brewBotToolResult({
      status: "started",
      agentId: target.id,
      note: `${name} has a new chat now. It keeps its profile, files, memory and routines, but not the earlier messages: make the next message self-contained.`,
    });
  return brewBotToolResult({
    status: "waiting",
    agentId: target.id,
    note: `${name} is busy. Its new chat starts when its turn and background work end, before your queued messages to it. A queued message from another sender that runs first ends the request; then call this tool again when it is free.`,
  });
});
