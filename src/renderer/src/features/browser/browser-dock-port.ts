import type { BrewBotDesktopApi } from "@brewbot/contracts/ipc";

export interface BrowserDockPort {
  agent: Pick<BrewBotDesktopApi["agent"], "respondToBrowserSecret">;
  browserDock: Pick<
    BrewBotDesktopApi["browserDock"],
    "getPresentation" | "onPresentation" | "performAction" | "setFrame"
  >;
}

export function browserDockPort(): BrowserDockPort {
  return window.brewbot;
}
