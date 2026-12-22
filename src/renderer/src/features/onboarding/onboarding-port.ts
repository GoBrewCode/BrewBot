import type { BrewBotDesktopApi } from "@brewbot/contracts/ipc";

export interface OnboardingPort {
  getSetupState: BrewBotDesktopApi["getSetupState"];
  saveSetup: BrewBotDesktopApi["saveSetup"];
  onSetupState: BrewBotDesktopApi["onSetupState"];
  servers: Pick<BrewBotDesktopApi["servers"], "previewInvite">;
  openUrl: BrewBotDesktopApi["openUrl"];
  getAnalyticsDefault: BrewBotDesktopApi["getAnalyticsDefault"];
}

export function onboardingPort(): OnboardingPort {
  return window.openbot;
}
