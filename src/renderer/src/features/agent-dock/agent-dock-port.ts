import type { BrewBotDesktopApi } from "@brewbot/contracts/ipc";

export interface AgentDockPort {
  agentDock: BrewBotDesktopApi["agentDock"];
  agent: Pick<BrewBotDesktopApi["agent"], "respondToBrowserSecret" | "importAttachmentData" | "discardDraftAttachment">;
}

export function agentDockPort(): AgentDockPort {
  return window.brewbot;
}
