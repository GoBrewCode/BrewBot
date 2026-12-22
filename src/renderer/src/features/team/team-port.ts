import type { BrewBotDesktopApi } from "@brewbot/contracts/ipc";

export interface TeamPort {
  servers: Pick<BrewBotDesktopApi["servers"], "onPresence" | "setTyping">;
}

export function teamPort(): TeamPort {
  return window.brewbot;
}
