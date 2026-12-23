import {
  decodeT3CodeFindResponse,
  T3_CODE_CAPABILITY,
  T3_CODE_ROUTES,
} from "@brewbot/contracts/team-protocol/t3-code-v1";
import { Effect } from "effect";
import { runCauseEffect } from "../../backend/effect-boundary";
import { findT3Code } from "../providers/t3-code-finder";
import type { RemoteServerManager } from "../remote-servers/remote-server-manager";
import type { IpcGroupHandlers } from "./define-ipc-group";
import { scopedQueryHandler } from "./scoped-handler";

export interface T3CodeIpcDependencies {
  remoteServers: Pick<RemoteServerManager, "supportsCapability" | "request">;
}

export function t3CodeIpcHandlers({ remoteServers }: T3CodeIpcDependencies): Pick<IpcGroupHandlers, "t3Code"> {
  return {
    t3Code: {
      find: scopedQueryHandler({
        local: () => Effect.runPromise(findT3Code()),
        remote: async (serverId) => {
          if (!remoteServers.supportsCapability(serverId, T3_CODE_CAPABILITY)) return null;
          return runCauseEffect(
            remoteServers.request(serverId, T3_CODE_ROUTES.find, decodeT3CodeFindResponse, {
              method: "POST",
              body: {},
            }),
          );
        },
      }),
    },
  };
}
