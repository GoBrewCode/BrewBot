import type { BrewBotDesktopApi } from "@brewbot/contracts/ipc";

export interface UsagePort {
  agent: Pick<BrewBotDesktopApi["agent"], "getHostAnalytics" | "listAgents" | "onScopedEvent">;
  servers: Pick<BrewBotDesktopApi["servers"], "onEvent">;
}

export function usagePort(): UsagePort {
  return window.openbot;
}
