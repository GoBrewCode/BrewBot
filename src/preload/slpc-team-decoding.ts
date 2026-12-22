import { isSlpcTeamDefaults, isSlpcTeamPending, isSlpcTeamResult } from "@brewbot/contracts/ipc";
import { guardedDecoder } from "@brewbot/contracts/ipc-decoding";

export const decodeSlpcTeamDefaults = guardedDecoder(isSlpcTeamDefaults, "SLPC team defaults response");
export const decodeSlpcTeamPending = guardedDecoder(isSlpcTeamPending, "SLPC team pending response");
export const decodeSlpcTeamResult = guardedDecoder(isSlpcTeamResult, "SLPC team create response");
