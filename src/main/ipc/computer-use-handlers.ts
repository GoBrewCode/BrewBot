import { createBrewBotLogger, toLogValue } from "@brewbot/logging";
import type { IpcMainInvokeEvent } from "electron";
import { runCauseEffect } from "../../backend/effect-boundary";
import type { ComputerUsePermissionHelpWindowController } from "../computer-use/computer-use-permission-help-window";
import type { CuaDriverRuntime } from "../computer-use/cua-driver-runtime";
import { MAC_PERMISSION_URLS } from "../platform/mac/mac-permission-urls";
import { parseMacPermission } from "./app-inputs";
import { authorizedHandler, eventHandler, handler, type IpcGroupHandlers, payloadHandler } from "./define-ipc-group";

const logger = createBrewBotLogger("computer-use");

export interface ComputerUseIpcDependencies {
  cuaDriver: Pick<CuaDriverRuntime, "state" | "setBrowserProfileAccess" | "setBackgroundOnly">;
  mainRendererIds: () => ReadonlySet<number>;
  hasScreenRecordingAccess: () => boolean;
  openExternal: (url: string) => Promise<void>;
  permissionHelp: Pick<
    ComputerUsePermissionHelpWindowController,
    "show" | "close" | "permissionApp" | "startDrag" | "reveal" | "rendererId" | "setGuideVisible"
  >;
}

export function computerUseIpcHandlers({
  cuaDriver,
  mainRendererIds,
  hasScreenRecordingAccess,
  openExternal,
  permissionHelp,
}: ComputerUseIpcDependencies): Pick<IpcGroupHandlers, "computerUse"> {
  const state = () => runCauseEffect(cuaDriver.state());
  const expectMainWindow = (event: IpcMainInvokeEvent) => {
    if (!event.senderFrame || event.senderFrame !== event.sender.mainFrame || !mainRendererIds().has(event.sender.id))
      throw new Error("Expected the main window.");
  };
  const expectSwitch = (value: unknown) => {
    if (typeof value !== "boolean") throw new Error("Expected a Computer Use switch value.");
    return value;
  };
  return {
    computerUse: {
      getState: handler(state),
      setBrowserProfileAccess: authorizedHandler(expectMainWindow, expectSwitch, (_event, enabled) =>
        runCauseEffect(cuaDriver.setBrowserProfileAccess(enabled)),
      ),
      setBackgroundOnly: authorizedHandler(expectMainWindow, expectSwitch, (_event, enabled) =>
        runCauseEffect(cuaDriver.setBackgroundOnly(enabled)),
      ),
      hasScreenRecordingAccess: handler(hasScreenRecordingAccess),
      reopenPermissionPane: payloadHandler(parseMacPermission, (permission) =>
        openExternal(MAC_PERMISSION_URLS[permission]),
      ),
      openPermissionPane: payloadHandler(parseMacPermission, async (permission) => {
        await openExternal(MAC_PERMISSION_URLS[permission]);
        await runCauseEffect(permissionHelp.show(permission)).catch((cause) => {
          logger.warn("The Computer Use permission steps could not be shown.", { cause: toLogValue(cause) });
        });
        return state();
      }),
      setPermissionGuideVisible: authorizedHandler(
        (event) => {
          if (
            event.sender.id !== permissionHelp.rendererId ||
            !event.senderFrame ||
            event.senderFrame !== event.sender.mainFrame
          ) {
            throw new Error("Expected the permission help window.");
          }
        },
        (value) => {
          if (typeof value !== "boolean") throw new Error("Expected permission guide visibility.");
          return value;
        },
        (_event, visible) => permissionHelp.setGuideVisible(visible),
      ),
      closePermissionHelp: handler(async () => {
        permissionHelp.close();
      }),
      getPermissionApp: eventHandler((event) => runCauseEffect(permissionHelp.permissionApp(event.sender.id))),
      startPermissionAppDrag: eventHandler((event) => runCauseEffect(permissionHelp.startDrag(event.sender))),
      revealPermissionApp: eventHandler(async (event) => {
        permissionHelp.reveal(event.sender.id);
      }),
    },
  };
}
