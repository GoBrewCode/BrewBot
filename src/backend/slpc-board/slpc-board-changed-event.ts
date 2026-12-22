import type { AgentEvent } from "@brewbot/contracts/ipc";

/** Tells clients to read the SLPC board again (R-SB-06). The event carries no payload. */
export function slpcBoardChangedEvent(): Extract<AgentEvent, { type: "slpc-board-changed" }> {
  return { type: "slpc-board-changed" };
}
