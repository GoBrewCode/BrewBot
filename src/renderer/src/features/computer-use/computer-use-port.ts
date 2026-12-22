import type { BrewBotDesktopApi } from "@brewbot/contracts/ipc";

export interface ComputerUsePort {
  computerUse: BrewBotDesktopApi["computerUse"];
  remoteDesktop: Pick<BrewBotDesktopApi["remoteDesktop"], "checkSetup">;
  update: Pick<BrewBotDesktopApi["update"], "getStatus" | "restartWhenIdle">;
}

export function computerUsePort(): ComputerUsePort {
  return window.brewbot;
}
