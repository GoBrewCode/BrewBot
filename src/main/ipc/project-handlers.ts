import type { OpenFactoryRun } from "@brewbot/contracts/ipc";
import type { AppTranslate } from "@brewbot/i18n";
import { type BrowserWindow, shell } from "electron";
import type { ProjectService } from "../../backend/projects/project-service";
import { pickFolder } from "../files/folder-dialog";
import { handler, type IpcGroupHandlers, payloadHandler } from "./define-ipc-group";
import {
  parseProjectActivityInput,
  parseProjectApproveInput,
  parseProjectArchiveInput,
  parseProjectAttachInput,
  parseProjectCreateInput,
  parseProjectFileInput,
  parseProjectInitInput,
  parseProjectReviewInput,
  parseProjectRunCheckInput,
  parseProjectReplanInput,
  parseProjectSendBackInput,
  parseProjectUpdateInput,
} from "./project-inputs";

export interface ProjectIpcDependencies {
  service: ProjectService;
  getMainWindow: () => BrowserWindow | null;
  translate: AppTranslate;
  runCheck: (channelId: string) => Promise<OpenFactoryRun>;
}

export function projectIpcHandlers({
  service,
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
      openFile: payloadHandler(parseProjectFileInput, async (input) => {
        const error = await shell.openPath(await service.worktreeFile(input));
        if (error !== "") throw new Error(error);
      }),
    },
  };
}
