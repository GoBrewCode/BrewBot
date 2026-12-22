import type { BrewBotDesktopApi } from "@brewbot/contracts/ipc";

export interface RemoteDesktopPort {
  remoteDesktop: Pick<
    BrewBotDesktopApi["remoteDesktop"],
    "connect" | "disconnect" | "list" | "onEvent" | "selectDisplay"
  >;
}

export function remoteDesktopPort(): RemoteDesktopPort {
  return window.openbot;
}
