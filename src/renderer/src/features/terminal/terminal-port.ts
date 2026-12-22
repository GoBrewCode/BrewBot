import type { BrewBotDesktopApi } from "@brewbot/contracts/ipc";

export interface TerminalPort {
  terminal: BrewBotDesktopApi["terminal"];
}

export function terminalPort(): TerminalPort {
  return window.openbot;
}
