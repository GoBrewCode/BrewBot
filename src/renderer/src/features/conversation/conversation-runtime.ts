import type {
  AgentEmailSendSettings,
  AgentNotificationLevelsSnapshot,
  AgentSessionSettings,
  AskSideQuestionInput,
  AttachmentSummary,
  BrewBotDesktopApi,
  FilePreview,
  NearWalletDesktopApi,
  ResetAgentSessionSettingInput,
  RetryTurnInput,
  SaveSkillSuggestionInput,
  SaveSkillSuggestionResult,
  SetAgentSessionSettingInput,
  TestRoutineInput,
  UpdateAgentEmailSendInput,
  WithdrawFeedbackResult,
} from "@brewbot/contracts/ipc";
import type { AgentMemorySourceApi } from "@brewbot/ui/features/conversation/AgentMemorySource";
import type { AttachmentMediaSource } from "@brewbot/ui/features/conversation/AttachmentCards";
import type { ImageCopies } from "@brewbot/ui/features/conversation/ImageLightbox";
import type { AgentSkillCalls, SkillCatalogCalls } from "../../skills-port";
import type { AgentTemplatePublishCalls } from "../agent-templates/agent-templates-port";
import type { BrowserProfileCalls } from "../browser/browser-profiles-port";
import type { FilesPort } from "../files/files-port";
import type { AgentFoldersApi, AgentInstructionsApi } from "./agent-folders-port";
import type { SharedTableCalls } from "./conversation-port";
import type { ConversationProps } from "./conversation-types";
import type { AgentMemoriesApi } from "./memories-port";
import type { EventRoutinesApi } from "./routine-webhooks-api";
import type { AgentRoutinesApi, RoutineResultsCalls } from "./routines-port";
import type { CodexLivePort } from "./stores/codex-live-conversation-store";
import type { GeminiLivePort } from "./stores/gemini-live-conversation-store";

type DraftImportApi = Pick<
  BrewBotDesktopApi["agent"],
  "discardDraftAttachment" | "importAttachmentData" | "onAttachmentImport"
>;

export interface ConversationRuntime {
  agent: DraftImportApi &
    Pick<
      BrewBotDesktopApi["agent"],
      | "downloadAttachments"
      | "editQueuedMessage"
      | "listInstalledSkills"
      | "listMcpServers"
      | "listWorkspaceDirectory"
      | "openAttachment"
      | "openSharedFile"
      | "openWorkspaceFile"
      | "previewSharedFile"
      | "previewWorkspaceFile"
      | "respondToBrowserSecret"
      | "setMessageReaction"
    > &
    Partial<Pick<BrewBotDesktopApi["agent"], "openMessageLink" | "pasteMessageLink" | "cancelMessageLink">> &
    Partial<Pick<BrewBotDesktopApi["agent"], "stopAttachmentDownload" | "onAttachmentDownload">> &
    Partial<Pick<BrewBotDesktopApi["agent"], "retryAttachmentImport" | "discardAttachmentImport">> &
    Partial<Pick<BrewBotDesktopApi["agent"], "testMcpServer">> &
    Partial<Pick<BrewBotDesktopApi["agent"], "readSpreadsheetCell" | "editSpreadsheetCell">> &
    Partial<
      Pick<
        BrewBotDesktopApi["agent"],
        | "openSpreadsheetPreview"
        | "renderSpreadsheetViewport"
        | "readSpreadsheetMedia"
        | "readSpreadsheetPreviewCell"
        | "closeSpreadsheetPreview"
      >
    >;
  browser: Pick<
    BrewBotDesktopApi["browser"],
    | "capturePreview"
    | "closePictureInPicture"
    | "closeWindow"
    | "focusWindow"
    | "navigate"
    | "onPictureInPictureEvent"
    | "onWindowEvent"
    | "open"
    | "openPictureInPicture"
    | "openWindow"
    | "publishWindowModel"
    | "reload"
    | "stop"
    | "answerPermission"
    | "answerHttpSignIn"
    | "changeElementNotes"
    | "takeElementNotes"
    | "releaseControl"
    | "setVisible"
    | "startTeach"
    | "stopTeach"
    | "takeControl"
  >;
  voice: Pick<
    BrewBotDesktopApi["voice"],
    | "getSettings"
    | "setSettings"
    | "getServer"
    | "onModelStatus"
    | "getModelStatus"
    | "prepareModel"
    | "downloadModel"
    | "transcribe"
    | "startStream"
    | "appendStream"
    | "finishStream"
    | "cancelStream"
    | "onStreamTranscript"
  >;
  openUrl: BrewBotDesktopApi["openUrl"];
  askSideQuestion?: ((input: AskSideQuestionInput) => Promise<string>) | undefined;
  sideQuestionThreads?: boolean | undefined;
  dictation?: boolean | undefined;
  liveVoice?: CodexLivePort | undefined;
  geminiLive?: GeminiLivePort | undefined;
  skillCatalog?: SkillCatalogCalls | undefined;
  withdrawFeedback?: ((input: { agentId: string; messageId: string }) => Promise<WithdrawFeedbackResult>) | undefined;
  nearWallet?: NearWalletDesktopApi | undefined;
  saveSkillSuggestion?: ((input: SaveSkillSuggestionInput) => Promise<SaveSkillSuggestionResult>) | undefined;
  retryTurn?: ((input: RetryTurnInput) => Promise<void>) | undefined;
  previewAttachment?: (attachment: AttachmentSummary) => Promise<FilePreview>;
  attachmentMedia?: AttachmentMediaSource;
  imageCopies?: ImageCopies | undefined;
  visualPage?: (attachment: AttachmentSummary) => Promise<string>;
  importFiles?: (files: File[]) => Promise<void>;
  cancelImportFiles?: () => Promise<void>;
  browserProfiles?: BrowserProfileCalls | undefined;
  routines?: AgentRoutinesApi | undefined;
  agentMemories?: AgentMemoriesApi | undefined;
  agentFolders?: AgentFoldersApi | undefined;
  agentInstructions?: AgentInstructionsApi | undefined;
  routineResultCalls?: RoutineResultsCalls | undefined;
  routineRunCommand?: ((input: TestRoutineInput) => Promise<string>) | undefined;
  agentMemoryLimit?: (() => Promise<number>) | undefined;
  storageCalls?: FilesPort | undefined;
  agentNotificationLevels?: AgentNotificationLevelCalls | undefined;
  admin?:
    | {
        skills: AgentSkillCalls;
        sharedTables: SharedTableCalls;
        agentTemplates: AgentTemplatePublishCalls;
        eventRoutines?: EventRoutinesApi | undefined;
        memorySource?: AgentMemorySourceApi | undefined;
        emailSend?: AgentEmailSendCalls | undefined;
        meetModelSettings?: BrewBotDesktopApi["agent"]["meetModelSettings"] | undefined;
        sessionSettings?:
          | {
              read(agentId: string): Promise<AgentSessionSettings>;
              set(input: SetAgentSessionSettingInput): Promise<AgentSessionSettings>;
              reset(input: ResetAgentSessionSettingInput): Promise<AgentSessionSettings>;
              subscribe?(agentId: string, listener: () => void): () => void;
            }
          | undefined;
      }
    | undefined;
}

export interface AgentEmailSendCalls {
  read(agentId: string): Promise<AgentEmailSendSettings>;
  update(input: UpdateAgentEmailSendInput): Promise<AgentEmailSendSettings>;
  subscribe(listener: () => void): () => void;
}

export interface AgentNotificationLevelCalls {
  list(): Promise<AgentNotificationLevelsSnapshot>;
  subscribe?(listener: (levels: AgentNotificationLevelsSnapshot) => void): () => void;
}

export function conversationRuntime(props: Pick<ConversationProps, "runtime">): ConversationRuntime {
  return props.runtime ?? window.brewbot;
}
