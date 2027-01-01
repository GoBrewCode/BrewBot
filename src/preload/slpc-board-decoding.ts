import {
  isSlpcApplyResult,
  isSlpcApproveResult,
  isSlpcBoardSettings,
  isSlpcChannelRoles,
  isSlpcConcurrency,
  isSlpcFactoryRunPage,
  isSlpcFactorySeries,
  isSlpcFactorySummary,
  isSlpcItemDetailOrNull,
  isSlpcItemPage,
  isSlpcOverview,
} from "@brewbot/contracts/ipc";
import { guardedDecoder } from "@brewbot/contracts/ipc-decoding";

export const decodeSlpcOverview = guardedDecoder(isSlpcOverview, "SLPC board overview response");
export const decodeSlpcItemPage = guardedDecoder(isSlpcItemPage, "SLPC board items response");
export const decodeSlpcItemDetail = guardedDecoder(isSlpcItemDetailOrNull, "SLPC board item response");
export const decodeSlpcApplyResult = guardedDecoder(isSlpcApplyResult, "SLPC board change response");
export const decodeSlpcBoardSettings = guardedDecoder(isSlpcBoardSettings, "SLPC board settings response");
export const decodeSlpcApproveResult = guardedDecoder(isSlpcApproveResult, "SLPC board approve response");
export const decodeSlpcChannelRoles = guardedDecoder(isSlpcChannelRoles, "SLPC board roles response");
export const decodeSlpcFactorySummary = guardedDecoder(isSlpcFactorySummary, "SLPC factory summary response");
export const decodeSlpcFactorySeries = guardedDecoder(isSlpcFactorySeries, "SLPC factory series response");
export const decodeSlpcFactoryRunPage = guardedDecoder(isSlpcFactoryRunPage, "SLPC factory runs response");
export const decodeSlpcConcurrency = guardedDecoder(isSlpcConcurrency, "SLPC board concurrency response");
