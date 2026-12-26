import type { BrewBotDesktopApi } from "@brewbot/contracts/ipc";
import type { CompanySignInCalls } from "./features/servers/ServerCompanySignInSection";

export interface AppPort {
  getAppInfo: BrewBotDesktopApi["getAppInfo"];
  getAppAppearancePreference: BrewBotDesktopApi["getAppAppearancePreference"];
  getAppInterfaceSizePreference: BrewBotDesktopApi["getAppInterfaceSizePreference"];
  getAppLanguagePreference: BrewBotDesktopApi["getAppLanguagePreference"];
  getAppLogoColorPreference: BrewBotDesktopApi["getAppLogoColorPreference"];
  listInstalledFonts: BrewBotDesktopApi["listInstalledFonts"];
  onAppAppearancePreference: BrewBotDesktopApi["onAppAppearancePreference"];
  onAppInterfaceSizePreference: BrewBotDesktopApi["onAppInterfaceSizePreference"];
  onAppLanguagePreference: BrewBotDesktopApi["onAppLanguagePreference"];
  onAppLogoColorPreference: BrewBotDesktopApi["onAppLogoColorPreference"];
  openExternal: BrewBotDesktopApi["openExternal"];
  getSentMessageStats: BrewBotDesktopApi["getSentMessageStats"];
  reportRendererTiming: BrewBotDesktopApi["reportRendererTiming"];
  openUrl: BrewBotDesktopApi["openUrl"];
  openChatWindow: BrewBotDesktopApi["openChatWindow"];
  openEmailWindow: BrewBotDesktopApi["openEmailWindow"];
  openDashboardWindow: BrewBotDesktopApi["openDashboardWindow"];
  getChatWindows: BrewBotDesktopApi["getChatWindows"];
  onChatWindows: BrewBotDesktopApi["onChatWindows"];
  onQuitShortcutHint: BrewBotDesktopApi["onQuitShortcutHint"];
  setAppAppearancePreference: BrewBotDesktopApi["setAppAppearancePreference"];
  setAppInterfaceSizePreference: BrewBotDesktopApi["setAppInterfaceSizePreference"];
  setAppLanguagePreference: BrewBotDesktopApi["setAppLanguagePreference"];
  setAppLogoColorPreference: BrewBotDesktopApi["setAppLogoColorPreference"];
  agent: Pick<
    BrewBotDesktopApi["agent"],
    | "manageOpenBotMcp"
    | "getMemberMessageStats"
    | "readConversationPage"
    | "searchConversationMessages"
    | "searchConversationFiles"
    | "listRoutines"
    | "listAgents"
    | "getStatus"
    | "listModels"
    | "updateAgent"
    | "onScopedEvent"
  >;
  providerAdmin: Pick<BrewBotDesktopApi["providerAdmin"], "accounts">;
  agentTemplates: Pick<BrewBotDesktopApi["agentTemplates"], "onOpenLink" | "takePendingLink">;
  acpRegistry: BrewBotDesktopApi["acpRegistry"];
  hostedSites: BrewBotDesktopApi["hostedSites"];
  billing: BrewBotDesktopApi["billing"];
  credits: BrewBotDesktopApi["credits"];
  referral: BrewBotDesktopApi["referral"];
  license: BrewBotDesktopApi["license"];
  auth: CompanySignInCalls &
    Pick<
      BrewBotDesktopApi["auth"],
      | "listOwnerTransfers"
      | "acceptOwnerTransfer"
      | "declineOwnerTransfer"
      | "onOwnerTransfersChanged"
      | "listExtensionSignInRequests"
      | "answerExtensionSignInRequest"
      | "denyExtensionSignInRequest"
      | "unsnoozeExtensionSignIn"
      | "onExtensionSignInRequestsChanged"
    >;
  hostedServers: BrewBotDesktopApi["hostedServers"];
  routineFeed: BrewBotDesktopApi["routineFeed"];
  phoneChat: BrewBotDesktopApi["phoneChat"];
  events: BrewBotDesktopApi["events"];
  plugins: Pick<BrewBotDesktopApi["plugins"], "onOpenListing" | "takePendingListing">;
  marketplace: Pick<
    BrewBotDesktopApi["marketplace"],
    "onOpenListing" | "takePendingListing" | "onOpenMcpInstall" | "takePendingMcpInstall"
  >;
  emailLinks: Pick<BrewBotDesktopApi["emailLinks"], "onOpen" | "takePending" | "openInMainWindow">;
  servers: Pick<
    BrewBotDesktopApi["servers"],
    "onInvite" | "takePendingInvite" | "getOwnerTransfer" | "startOwnerTransfer" | "cancelOwnerTransfer"
  >;
}

export function appPort(): AppPort {
  return window.brewbot;
}
