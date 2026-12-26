import type { ServerSummary } from "@brewbot/contracts/ipc";
import { SLPC_BOARD_CAPABILITY } from "@brewbot/contracts/team-protocol/slpc-board-v1";
import { serverCanAdminister } from "../servers/server-capabilities";

export function slpcBoardAvailable(server: ServerSummary | undefined, enabled: boolean | undefined): boolean {
  return serverCanAdminister(server, SLPC_BOARD_CAPABILITY) && enabled === true;
}
