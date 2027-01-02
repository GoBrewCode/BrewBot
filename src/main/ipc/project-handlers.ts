import type { OpenFactoryRun } from "@brewbot/contracts/ipc";
import type { AppTranslate } from "@brewbot/i18n";
import { type BrowserWindow, shell } from "electron";
import type { ProjectDocuments } from "../../backend/projects/project-documents";
import type { ProjectService } from "../../backend/projects/project-service";
import type { WorkspaceImport } from "../../backend/workspace-import/project-import";
import { pickFiles, pickFolder } from "../files/folder-dialog";
import { handler, type IpcGroupHandlers, payloadHandler } from "./define-ipc-group";
import {
  openProjectFile,
  parseProjectActivityInput,
  parseProjectApproveInput,
  parseProjectArchiveInput,
  parseProjectAttachInput,
  parseProjectCreateInput,
  parseProjectDocumentAddInput,
  parseProjectDocumentInput,
  parseProjectDocumentListInput,
  parseProjectFileInput,
  parseProjectInitInput,
  parseProjectReplanInput,
  parseProjectReviewInput,
  parseProjectRunCheckInput,
  parseProjectSaveFilesInput,
  parseProjectSendBackInput,
  parseProjectUpdateInput,
  parseWorkspaceImportRunInput,
} from "./project-inputs";

export interface ProjectIpcDependencies {
  service: ProjectService;
  documents: ProjectDocuments;
  workspaceImport: WorkspaceImport;
  getMainWindow: () => BrowserWindow | null;
  translate: AppTranslate;
  runCheck: (channelId: string) => Promise<OpenFactoryRun>;
}

export function projectIpcHandlers({
  service,
  documents,
  workspaceImport,
  getMainWindow,
  translate,
  runCheck,
}: ProjectIpcDependencies): Pick<IpcGroupHandlers, "projects"> {
  return {
    projects: {
      chooseFolder: handler(async () => {
        const picked = await pickFolder(getMainWindow(), {
          title: translate("dialog.chooseProjectFolder"),
          properties: ["openDirectory"],
        });
        return picked === undefined ? null : service.prepareFolder(picked);
      }),
      initFolder: payloadHandler(parseProjectInitInput, (input) => service.initFolder(input.token)),
      create: payloadHandler(parseProjectCreateInput, (input) => service.create(input)),
      attachFolder: payloadHandler(parseProjectAttachInput, (input) => service.attachFolder(input)),
      list: handler(() => service.list()),
      unassignedWork: handler(() => service.unassignedWork()),
      update: payloadHandler(parseProjectUpdateInput, (input) => service.update(input)),
      archive: payloadHandler(parseProjectArchiveInput, (input) => service.archive(input.channelId)),
      runCheck: payloadHandler(parseProjectRunCheckInput, (input) => runCheck(input.channelId)),
      overview: handler(() => service.overview()),
      activity: payloadHandler(parseProjectActivityInput, (input) => service.activity(input.channelId)),
      review: payloadHandler(parseProjectReviewInput, (input) => service.review(input)),
      approve: payloadHandler(parseProjectApproveInput, (input) => service.approve(input)),
      sendBack: payloadHandler(parseProjectSendBackInput, (input) => service.sendBack(input)),
      replan: payloadHandler(parseProjectReplanInput, (input) => service.replan(input)),
      stopTask: payloadHandler(parseProjectReviewInput, (input) => service.stopTask(input)),
      resumeTask: payloadHandler(parseProjectReviewInput, (input) => service.resumeTask(input)),
      worktreeSize: payloadHandler(parseProjectReviewInput, (input) => service.worktreeSize(input)),
      removeWorktree: payloadHandler(parseProjectReviewInput, (input) => service.removeWorktree(input)),
      openFile: payloadHandler(parseProjectFileInput, async (input) =>
        openProjectFile(await service.worktreeFile(input), shell),
      ),
      listFiles: payloadHandler(parseProjectReviewInput, (input) => service.listFiles(input)),
      readFile: payloadHandler(parseProjectFileInput, (input) => service.readFile(input)),
      saveFiles: payloadHandler(parseProjectSaveFilesInput, (input) => service.saveFiles(input)),
      workspaceChoose: handler(async () => {
        const picked = await pickFolder(getMainWindow(), {
          title: translate("dialog.chooseWorkspaceFolder"),
          properties: ["openDirectory"],
        });
        return picked === undefined ? null : workspaceImport.choose(picked);
      }),
      workspaceRun: payloadHandler(parseWorkspaceImportRunInput, (input) => workspaceImport.run(input)),
      documentList: payloadHandler(parseProjectDocumentListInput, (input) => documents.list(input.channelId)),
      documentAdd: payloadHandler(parseProjectDocumentAddInput, async (input) => {
        const picked = await pickFiles(getMainWindow(), {
          title: translate("dialog.chooseProjectDocuments"),
          properties: ["openFile", "multiSelections"],
        });
        return picked === undefined
          ? documents.list(input.channelId)
          : documents.add(input.channelId, input.section, picked);
      }),
      documentOpen: payloadHandler(parseProjectDocumentInput, async (input) =>
        openProjectFile(await documents.open(input.channelId, input.path), shell),
      ),
      documentRemove: payloadHandler(parseProjectDocumentInput, (input) =>
        documents.remove(input.channelId, input.path),
      ),
    },
  };
}
