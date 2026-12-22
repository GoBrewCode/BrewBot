import type { BrewBotDesktopApi } from "@brewbot/contracts/ipc";

export interface WrappedPort {
  agent: Pick<BrewBotDesktopApi["agent"], "getServerRecap">;
}

export function wrappedPort(): WrappedPort {
  return window.openbot;
}
