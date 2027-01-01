import {
  isSlpcApplyResult,
  isSlpcApproveResult,
  isSlpcBoardSettings,
  isSlpcChannelRoles,
  isSlpcFactoryRunPage,
  isSlpcFactorySeries,
  isSlpcFactorySummary,
  isSlpcItemDetailOrNull,
  isSlpcItemPage,
  isSlpcOverview,
} from "@brewbot/contracts/ipc";
import { guardedDecoder } from "@brewbot/contracts/ipc-decoding";
import {
  SLPC_BOARD_CAPABILITY,
  SLPC_BOARD_ROUTES,
  SLPC_FACTORY_CAPABILITY,
  SLPC_FACTORY_ROUTES,
} from "@brewbot/contracts/team-protocol/slpc-board-v1";
import { sourceText } from "@brewbot/i18n/source";
import { Effect } from "effect";
import { runCauseEffect } from "../../backend/effect-boundary";
import type { SlpcBoardOperations } from "../../backend/slpc-board/slpc-board-handle";
import type { RemoteRequestFn } from "../remote-servers/remote-server-client";
import type { IpcGroupHandlers } from "./define-ipc-group";
import { scopedHandler, scopedQueryHandler } from "./scoped-handler";
import {
  parseSlpcApprove,
  parseSlpcAsk,
  parseSlpcBoardSettings,
  parseSlpcChange,
  parseSlpcChannel,
  parseSlpcFactory,
  parseSlpcFactoryRuns,
  parseSlpcFactorySeries,
  parseSlpcItem,
  parseSlpcItems,
  parseSlpcNewGoal,
  parseSlpcSetRole,
  SLPC_LOCAL_ACTOR,
} from "./slpc-board-inputs";

interface SlpcBoardIpcDependencies {
  slpcBoard: SlpcBoardOperations;
  remoteServers: {
    supportsCapability(
      serverId: string,
      capability: typeof SLPC_BOARD_CAPABILITY | typeof SLPC_FACTORY_CAPABILITY,
    ): boolean;
    request: RemoteRequestFn;
  };
}

export function slpcBoardIpcHandlers({
  slpcBoard,
  remoteServers,
}: SlpcBoardIpcDependencies): Pick<IpcGroupHandlers, "slpcBoard"> {
  function remoteAt<T>(
    path: string,
    capability: typeof SLPC_BOARD_CAPABILITY | typeof SLPC_FACTORY_CAPABILITY,
    guard: (value: unknown) => value is T,
  ) {
    return (body: unknown, serverId: string): Promise<T> => {
      if (!remoteServers.supportsCapability(serverId, capability))
        throw new Error(sourceText("error.slpc.serverTooOld"));
      const decode = guardedDecoder(guard, "remote SLPC board data");
      return runCauseEffect(remoteServers.request(serverId, path, decode, { method: "POST", body }));
    };
  }
  function remote<T>(route: keyof typeof SLPC_BOARD_ROUTES, guard: (value: unknown) => value is T) {
    return remoteAt(SLPC_BOARD_ROUTES[route], SLPC_BOARD_CAPABILITY, guard);
  }
  function factoryRemote<T>(route: keyof typeof SLPC_FACTORY_ROUTES, guard: (value: unknown) => value is T) {
    return remoteAt(SLPC_FACTORY_ROUTES[route], SLPC_FACTORY_CAPABILITY, guard);
  }
  return {
    slpcBoard: {
      overview: scopedQueryHandler({
        local: () => Effect.runPromise(slpcBoard.overview()),
        remote: (serverId) => remote("overview", isSlpcOverview)({}, serverId),
      }),
      items: scopedHandler(parseSlpcItems, {
        local: (input) => Effect.runPromise(slpcBoard.items(input)),
        remote: remote("items", isSlpcItemPage),
      }),
      item: scopedHandler(parseSlpcItem, {
        local: (input) => Effect.runPromise(slpcBoard.item(input.itemId)),
        remote: remote("item", isSlpcItemDetailOrNull),
      }),
      apply: scopedHandler(parseSlpcChange, {
        local: (change) => Effect.runPromise(slpcBoard.apply(change, SLPC_LOCAL_ACTOR)),
        remote: remote("apply", isSlpcApplyResult),
      }),
      enabled: scopedQueryHandler({
        local: () => Effect.runPromise(slpcBoard.settings()),
        remote: (serverId) => remote("enabled", isSlpcBoardSettings)({}, serverId),
      }),
      setEnabled: scopedHandler(parseSlpcBoardSettings, {
        local: (input) => Effect.runPromise(slpcBoard.setSettings(input)),
        remote: remote("setEnabled", isSlpcBoardSettings),
      }),
      roles: scopedHandler(parseSlpcChannel, {
        local: (input) => Effect.runPromise(slpcBoard.roles(input.channelId)),
        remote: remote("roles", isSlpcChannelRoles),
      }),
      concurrency: scopedHandler(parseSlpcChannel, {
        local: (input) => Effect.runPromise(slpcBoard.concurrency(input.channelId)),
        remote: () => {
          throw new Error(sourceText("error.slpc.serverTooOld"));
        },
      }),
      setRole: scopedHandler(parseSlpcSetRole, {
        local: (input) => Effect.runPromise(slpcBoard.setRole(input)),
        remote: remote("setRole", isSlpcChannelRoles),
      }),
      newGoal: scopedHandler(parseSlpcNewGoal, {
        local: (input) => Effect.runPromise(slpcBoard.newGoal(input, SLPC_LOCAL_ACTOR)),
        remote: remote("newGoal", isSlpcApplyResult),
      }),
      approve: scopedHandler(parseSlpcApprove, {
        local: (input) => Effect.runPromise(slpcBoard.approve(input, SLPC_LOCAL_ACTOR)),
        remote: remote("approve", isSlpcApproveResult),
      }),
      dropItem: scopedHandler(parseSlpcItem, {
        local: (input) => Effect.runPromise(slpcBoard.dropItem(input.itemId, SLPC_LOCAL_ACTOR)),
        remote: remote("dropItem", isSlpcApplyResult),
      }),
      deleteItem: scopedHandler(parseSlpcItem, {
        local: (input) => Effect.runPromise(slpcBoard.deleteItem(input.itemId)),
        remote: remote("deleteItem", isSlpcApplyResult),
      }),
      askForChanges: scopedHandler(parseSlpcAsk, {
        local: (input) => Effect.runPromise(slpcBoard.askForChanges(input, SLPC_LOCAL_ACTOR)),
        remote: remote("askForChanges", isSlpcApplyResult),
      }),
      factory: scopedHandler(parseSlpcFactory, {
        local: (input) => Effect.runPromise(slpcBoard.factory(input)),
        remote: factoryRemote("factory", isSlpcFactorySummary),
      }),
      factorySeries: scopedHandler(parseSlpcFactorySeries, {
        local: (input) => Effect.runPromise(slpcBoard.factorySeries(input)),
        remote: factoryRemote("factorySeries", isSlpcFactorySeries),
      }),
      factoryRuns: scopedHandler(parseSlpcFactoryRuns, {
        local: (input) => Effect.runPromise(slpcBoard.factoryRuns(input)),
        remote: factoryRemote("factoryRuns", isSlpcFactoryRunPage),
      }),
    },
  };
}
