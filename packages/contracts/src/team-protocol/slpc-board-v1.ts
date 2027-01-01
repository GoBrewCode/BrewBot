import {
  isSlpcApplyResult,
  isSlpcApproveInput,
  isSlpcApproveResult,
  isSlpcAskInput,
  isSlpcBoardSettings,
  isSlpcChange,
  isSlpcChannelInput,
  isSlpcChannelRoles,
  isSlpcItemDetailOrNull,
  isSlpcItemInput,
  isSlpcItemPage,
  isSlpcItemsInput,
  isSlpcNewGoalInput,
  isSlpcOverview,
  isSlpcSetRoleInput,
} from "../ipc-slpc-board";
import {
  isSlpcFactoryInput,
  isSlpcFactoryRunPage,
  isSlpcFactoryRunsInput,
  isSlpcFactorySeries,
  isSlpcFactorySeriesInput,
  isSlpcFactorySummary,
} from "../ipc-slpc-factory";
import { copyJsonValue } from "../json-value";
import { isDynamicRecord } from "../runtime-values";
import { type AdminDecoder, adminRoute, empty, type OptionalRouteCodec } from "./admin-wire";
import { decodeTeamProtocolV2Json } from "./webrtc-framing";

export const SLPC_BOARD_CAPABILITY = "slpc-board-v1";
export const SLPC_FACTORY_CAPABILITY = "slpc-factory-v1";

export const SLPC_BOARD_ROUTES = {
  overview: "/v1/slpc-board/overview",
  items: "/v1/slpc-board/items",
  item: "/v1/slpc-board/item",
  apply: "/v1/slpc-board/apply",
  enabled: "/v1/slpc-board/enabled",
  setEnabled: "/v1/slpc-board/set-enabled",
  roles: "/v1/slpc-board/roles",
  setRole: "/v1/slpc-board/set-role",
  newGoal: "/v1/slpc-board/new-goal",
  approve: "/v1/slpc-board/approve",
  dropItem: "/v1/slpc-board/drop-item",
  deleteItem: "/v1/slpc-board/delete-item",
  askForChanges: "/v1/slpc-board/ask-for-changes",
} as const;

export const SLPC_FACTORY_ROUTES = {
  factory: "/v1/slpc-board/factory",
  factorySeries: "/v1/slpc-board/factory-series",
  factoryRuns: "/v1/slpc-board/factory-runs",
} as const;

export type SlpcBoardEvent = { type: "slpc-board-changed" };

export function slpcBoardEvent(value: unknown): SlpcBoardEvent | null {
  if (!isDynamicRecord(value) || value.type !== "slpc-board-changed") return null;
  return { type: "slpc-board-changed" };
}

const checked =
  (guard: (value: unknown) => boolean): AdminDecoder =>
  (value) => {
    if (!guard(value)) throw new Error("Invalid SLPC board data.");
    return decodeTeamProtocolV2Json(copyJsonValue(value));
  };

const applied = checked(isSlpcApplyResult);
const settings = checked(isSlpcBoardSettings);
const roles = checked(isSlpcChannelRoles);
const item = checked(isSlpcItemInput);

export const SLPC_BOARD_CODECS: ReadonlyMap<string, OptionalRouteCodec> = new Map([
  [SLPC_BOARD_ROUTES.overview, adminRoute(empty, checked(isSlpcOverview))],
  [SLPC_BOARD_ROUTES.items, adminRoute(checked(isSlpcItemsInput), checked(isSlpcItemPage))],
  [SLPC_BOARD_ROUTES.item, adminRoute(item, checked(isSlpcItemDetailOrNull))],
  [SLPC_BOARD_ROUTES.apply, adminRoute(checked(isSlpcChange), applied)],
  [SLPC_BOARD_ROUTES.enabled, adminRoute(empty, settings)],
  [SLPC_BOARD_ROUTES.setEnabled, adminRoute(settings, settings)],
  [SLPC_BOARD_ROUTES.roles, adminRoute(checked(isSlpcChannelInput), roles)],
  [SLPC_BOARD_ROUTES.setRole, adminRoute(checked(isSlpcSetRoleInput), roles)],
  [SLPC_BOARD_ROUTES.newGoal, adminRoute(checked(isSlpcNewGoalInput), applied)],
  [SLPC_BOARD_ROUTES.approve, adminRoute(checked(isSlpcApproveInput), checked(isSlpcApproveResult))],
  [SLPC_BOARD_ROUTES.dropItem, adminRoute(item, applied)],
  [SLPC_BOARD_ROUTES.deleteItem, adminRoute(item, applied)],
  [SLPC_BOARD_ROUTES.askForChanges, adminRoute(checked(isSlpcAskInput), applied)],
  [SLPC_FACTORY_ROUTES.factory, adminRoute(checked(isSlpcFactoryInput), checked(isSlpcFactorySummary))],
  [SLPC_FACTORY_ROUTES.factorySeries, adminRoute(checked(isSlpcFactorySeriesInput), checked(isSlpcFactorySeries))],
  [SLPC_FACTORY_ROUTES.factoryRuns, adminRoute(checked(isSlpcFactoryRunsInput), checked(isSlpcFactoryRunPage))],
]);
