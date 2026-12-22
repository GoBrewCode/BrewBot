import type { BrewBotDesktopApi } from "@brewbot/contracts/ipc";

export interface AccountPort {
  agent: Pick<BrewBotDesktopApi["agent"], "getUsage">;
  auth: Pick<
    BrewBotDesktopApi["auth"],
    | "cancelAccountDeletion"
    | "cancelMobileConnect"
    | "createMobileConnect"
    | "createMobileConnectLink"
    | "getAccountDeletion"
    | "getMobileConnectLink"
    | "getState"
    | "listAccountSessions"
    | "listMobileConnectedDevices"
    | "logout"
    | "onEvent"
    | "openCompanySignIn"
    | "openHumanCheck"
    | "requestEmailCode"
    | "retry"
    | "scheduleAccountDeletion"
    | "revokeAccountSession"
    | "revokeMobileConnectedDevice"
    | "revokeMobileConnectLink"
    | "updateAvatar"
    | "updateChatColor"
    | "updateFollowUpPreferences"
    | "updateName"
    | "verifyEmailCode"
  >;
}

export function accountPort(): AccountPort {
  return window.brewbot;
}
