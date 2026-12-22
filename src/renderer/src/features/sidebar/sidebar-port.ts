import type { BrewBotDesktopApi } from "@brewbot/contracts/ipc";

export interface SidebarPort {
  agent: Pick<
    BrewBotDesktopApi["agent"],
    "getSidebarLayout" | "mutateSidebarLayout" | "getSidebarPins" | "setSidebarPins" | "seedSidebarPins"
  >;
  storage: Pick<BrewBotDesktopApi["storage"], "getDisk" | "getMachineMetrics">;
  hostAdmin: Pick<BrewBotDesktopApi["hostAdmin"], "getMachineAlerts">;
}

export type SidebarCardsPort = Pick<SidebarPort, "storage" | "hostAdmin">;

export function sidebarPort(): SidebarPort {
  return window.openbot;
}
