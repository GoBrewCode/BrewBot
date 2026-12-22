import type { BrewBotDesktopApi } from "@brewbot/contracts/ipc";

export interface VoicePort {
  voice: BrewBotDesktopApi["voice"];
}

export function voicePort(): VoicePort {
  return window.openbot;
}
