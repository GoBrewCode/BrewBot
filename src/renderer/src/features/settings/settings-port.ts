import type { BrewBotDesktopApi } from "@brewbot/contracts/ipc";

export interface SettingsPort {
  getAgentDefaults: BrewBotDesktopApi["getAgentDefaults"];
  getAgentMemoryLimitPreference: BrewBotDesktopApi["getAgentMemoryLimitPreference"];
  getAnalyticsPreference: BrewBotDesktopApi["getAnalyticsPreference"];
  getAppInfo: BrewBotDesktopApi["getAppInfo"];
  getAppBehaviorPreference: BrewBotDesktopApi["getAppBehaviorPreference"];
  getApprovalAutomation: BrewBotDesktopApi["getApprovalAutomation"];
  getBusyMessageModePreference: BrewBotDesktopApi["getBusyMessageModePreference"];
  getExternalLinkPreference: BrewBotDesktopApi["getExternalLinkPreference"];
  listExternalLinkBrowsers: BrewBotDesktopApi["listExternalLinkBrowsers"];
  chooseExternalLinkApp: BrewBotDesktopApi["chooseExternalLinkApp"];
  onExternalLinkFallback: BrewBotDesktopApi["onExternalLinkFallback"];
  getRemoteNetworkRoute: BrewBotDesktopApi["getRemoteNetworkRoute"];
  getRemoteSessionReusePreference: BrewBotDesktopApi["getRemoteSessionReusePreference"];
  onAgentMemoryLimitPreference: BrewBotDesktopApi["onAgentMemoryLimitPreference"];
  onAnalyticsPreference: BrewBotDesktopApi["onAnalyticsPreference"];
  onApprovalAutomation: BrewBotDesktopApi["onApprovalAutomation"];
  onOpenSettings: BrewBotDesktopApi["onOpenSettings"];
  onTelemetryPreference: BrewBotDesktopApi["onTelemetryPreference"];
  onOpenUpdateSettings: BrewBotDesktopApi["onOpenUpdateSettings"];
  setAnalyticsPreference: BrewBotDesktopApi["setAnalyticsPreference"];
  setAppBehaviorPreference: BrewBotDesktopApi["setAppBehaviorPreference"];
  setExternalLinkPreference: BrewBotDesktopApi["setExternalLinkPreference"];
  setRemoteNetworkRoute: BrewBotDesktopApi["setRemoteNetworkRoute"];
  setRemoteSessionReusePreference: BrewBotDesktopApi["setRemoteSessionReusePreference"];
  setTelemetryPreference: BrewBotDesktopApi["setTelemetryPreference"];
  agent: Pick<
    BrewBotDesktopApi["agent"],
    | "listAgents"
    | "listChannels"
    | "updateAgent"
    | "listAgentNotificationLevels"
    | "setAgentNotificationLevel"
    | "getNotificationRules"
    | "setNotificationDefaults"
    | "setNotificationException"
    | "removeNotificationException"
    | "onScopedEvent"
    | "onSyncChanged"
  >;
  dynamicIsland: Pick<
    BrewBotDesktopApi["dynamicIsland"],
    "getBuiltInDisplayGeometry" | "getPreference" | "onPreference" | "setPreference" | "setXWayland"
  >;
  notifications: Pick<BrewBotDesktopApi["notifications"], "getPreference" | "openSettings" | "setPreference" | "test">;
  update: Pick<BrewBotDesktopApi["update"], "getPreference" | "onPreference" | "setPreference">;
}

export function settingsPort(): SettingsPort {
  return window.brewbot;
}
