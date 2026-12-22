import type { BrewBotDesktopApi, DeleteSharedTableInput, SharedTable } from "@brewbot/contracts/ipc";

export interface ConversationPort {
  dynamicIsland: Pick<BrewBotDesktopApi["dynamicIsland"], "openBrowserTakeover">;
  agent: Pick<
    BrewBotDesktopApi["agent"],
    | "addPreviewPage"
    | "getAgentEmailSend"
    | "updateAgentEmailSend"
    | "readAgentSessionSettings"
    | "listAgentNotificationLevels"
    | "askSideQuestion"
    | "saveSkillSuggestion"
    | "retryTurn"
    | "setAgentSessionSetting"
    | "resetAgentSessionSetting"
    | "onScopedEvent"
    | "deleteConversationMessage"
    | "deleteTable"
    | "listMemories"
    | "listPinnedMessages"
    | "listRoutines"
    | "listTables"
    | "markConversationRead"
    | "markConversationUnread"
    | "readConversationPage"
    | "releaseFilePreview"
    | "searchConversationMessages"
    | "sendMessage"
    | "setMessagePinned"
    | "withdrawFeedback"
  >;
  browser: Pick<
    BrewBotDesktopApi["browser"],
    | "capturePreview"
    | "closeWindow"
    | "finishLocalSignIn"
    | "onLiveViewEvent"
    | "onWindowEvent"
    | "openLocalSignIn"
    | "sendLiveViewInput"
    | "startLiveView"
    | "stopLiveView"
  >;
  servers: Pick<
    BrewBotDesktopApi["servers"],
    | "listDirectThreads"
    | "markDirectRead"
    | "onDirectMessage"
    | "onDirectTyping"
    | "readDirectConversationPage"
    | "sendDirectMessage"
    | "setDirectTyping"
  >;
  storage: Pick<BrewBotDesktopApi["storage"], "openLocation">;
  hostAdmin: Pick<BrewBotDesktopApi["hostAdmin"], "getAgentAccess">;
  browserDock: Pick<BrewBotDesktopApi["browserDock"], "publishPresentation" | "onAction" | "onShown">;
}

export function conversationPort(): ConversationPort {
  return window.brewbot;
}

export function releaseFilePreviewPage(pageUrl: string | undefined): void {
  if (pageUrl) {
    const release = conversationPort().agent.releaseFilePreview(pageUrl);
    void release.catch(() => undefined);
  }
}

export function previewPageOwner() {
  let held: string | undefined;
  return (page?: string) => {
    if (held === page) return;
    const previous = held;
    held = page;
    if (previous) releaseFilePreviewPage(previous);
  };
}

export interface SharedTableCalls {
  listTables(): Promise<SharedTable[]>;
  deleteTable(input: DeleteSharedTableInput): Promise<void>;
}
