import type { AttachmentDownloadProgress, BrewBotDesktopApi } from "@brewbot/contracts/ipc";

export interface FilesPort {
  agent: Pick<BrewBotDesktopApi["agent"], "listAgents">;
  storage: Pick<BrewBotDesktopApi["storage"], "clear" | "deleteFile" | "getUsage" | "openFile"> &
    Partial<
      Pick<
        BrewBotDesktopApi["storage"],
        | "getRemovableRuntimes"
        | "removeRemovableRuntimes"
        | "getMachineMetrics"
        | "getDisk"
        | "getLibraryFolders"
        | "changeLibraryFolders"
      >
    >;
  hostAdmin?: Pick<BrewBotDesktopApi["hostAdmin"], "getMachineAlerts" | "setMachineAlerts">;
  backgroundProcesses?: Pick<BrewBotDesktopApi["backgroundProcesses"], "list" | "stop">;
  onLibraryFoldersChanged?: (serverId: string, listener: () => void) => () => void;
  onFileTransfer?: (listener: (progress: AttachmentDownloadProgress) => void) => () => void;
}

export function filesPort(): FilesPort {
  const api = window.openbot;
  return {
    agent: api.agent,
    storage: api.storage,
    hostAdmin: api.hostAdmin,
    backgroundProcesses: api.backgroundProcesses,
    onFileTransfer: api.agent.onAttachmentDownload,
    onLibraryFoldersChanged: (serverId, listener) =>
      api.agent.onScopedEvent((scoped) => {
        if (scoped.serverId === serverId && scoped.event.type === "library-folders-changed") listener();
      }),
  };
}
