import type { AttachmentSummary, BrewBotDesktopApi, FilePreview } from "@brewbot/contracts/ipc";
import type { AttachmentMediaSource } from "@brewbot/ui/features/conversation/AttachmentCards";
import type { ChannelMemoriesApi } from "../conversation/memories-port";
import type { EventRoutinesApi } from "../conversation/routine-webhooks-api";
import type { ChannelRoutinesApi } from "../conversation/routines-port";
import type { ChannelFoldersApi } from "./channel-folders-port";

export interface ChannelsPort {
  agent: Pick<
    BrewBotDesktopApi["agent"],
    | "channelCommand"
    | "chooseAttachments"
    | "listChannels"
    | "openAttachment"
    | "readChannel"
    | "respondToApproval"
    | "respondToBrowserSecret"
    | "respondToBrowserTakeover"
    | "respondToPrompt"
  > &
    ChannelMemoriesApi &
    ChannelRoutinesApi &
    Partial<Pick<BrewBotDesktopApi["agent"], "discardDraftAttachment" | "downloadAttachments">> &
    Partial<Pick<BrewBotDesktopApi["agent"], "deleteChannelMessage">> &
    Partial<Pick<BrewBotDesktopApi["agent"], "setChannelImage">> &
    Partial<
      Pick<
        BrewBotDesktopApi["agent"],
        "readMediaApproval" | "respondToMediaApproval" | "respondToCreditsHold" | "setCreditsAskMuted"
      >
    > &
    Partial<ChannelFoldersApi & Pick<BrewBotDesktopApi["agent"], "chooseChannelFolder">> &
    Partial<
      Pick<
        BrewBotDesktopApi["agent"],
        "clearChannelContext" | "compactChannelContext" | "channelCompactAvailability" | "deleteChannelHistory"
      >
    >;
  eventRoutines?: EventRoutinesApi | undefined;
  browser: Pick<BrewBotDesktopApi["browser"], "capturePreview">;
  openUrl: BrewBotDesktopApi["openUrl"];
  fileActions: "native" | "browser";
  previewAttachment?: (attachment: AttachmentSummary) => Promise<FilePreview>;
  attachmentMedia?: AttachmentMediaSource;
  visualPage?: (attachment: AttachmentSummary) => Promise<string>;
  importAttachments?: (files: File[]) => Promise<AttachmentSummary[]>;
  onAttachmentImport?: BrewBotDesktopApi["agent"]["onAttachmentImport"];
}

export function channelsPort(): ChannelsPort {
  const api = window.openbot;
  return {
    agent: api.agent,
    browser: api.browser,
    openUrl: (url) => api.openUrl(url),
    fileActions: "native",
    onAttachmentImport: (listener) => api.agent.onAttachmentImport(listener),
  };
}
