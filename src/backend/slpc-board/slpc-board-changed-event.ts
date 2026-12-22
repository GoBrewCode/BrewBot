import type { AgentEvent } from "@brewbot/contracts/ipc";

export function slpcBoardChangedEvent(): Extract<AgentEvent, { type: "slpc-board-changed" }> {
  return { type: "slpc-board-changed" };
}
