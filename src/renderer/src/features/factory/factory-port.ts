import type {
  ProjectActivity,
  ProjectActivityInput,
  ProjectApproveInput,
  ProjectArchiveInput,
  ProjectAttachInput,
  ProjectCreateInput,
  ProjectFileInput,
  ProjectFileText,
  ProjectFolderChoice,
  ProjectInitInput,
  ProjectOverview,
  ProjectReplanInput,
  ProjectReview,
  ProjectReviewInput,
  ProjectSaveFilesInput,
  ProjectSendBackInput,
  ProjectSummary,
  ProjectUnassignedWork,
  ProjectUpdateInput,
  ProjectWorktreeSize,
} from "@brewbot/contracts/ipc";

export interface FactoryHost {
  chooseFolder(): Promise<ProjectFolderChoice | null>;
  initFolder(input: ProjectInitInput): Promise<ProjectFolderChoice>;
  create(input: ProjectCreateInput): Promise<ProjectSummary>;
  attachFolder(input: ProjectAttachInput): Promise<ProjectSummary>;
  list(): Promise<ProjectSummary[]>;
  unassignedWork(): Promise<ProjectUnassignedWork[]>;
  update(input: ProjectUpdateInput): Promise<ProjectSummary>;
  archive(input: ProjectArchiveInput): Promise<void>;
  overview(): Promise<ProjectOverview[]>;
  activity(input: ProjectActivityInput): Promise<ProjectActivity>;
  review(input: ProjectReviewInput): Promise<ProjectReview>;
  approve(input: ProjectApproveInput): Promise<void>;
  sendBack(input: ProjectSendBackInput): Promise<void>;
  replan(input: ProjectReplanInput): Promise<void>;
  worktreeSize(input: ProjectReviewInput): Promise<ProjectWorktreeSize>;
  removeWorktree(input: ProjectReviewInput): Promise<void>;
  stopTask(input: ProjectReviewInput): Promise<void>;
  resumeTask(input: ProjectReviewInput): Promise<void>;
  openFile(input: ProjectFileInput): Promise<void>;
  listFiles(input: ProjectReviewInput): Promise<string[]>;
  readFile(input: ProjectFileInput): Promise<ProjectFileText>;
  saveFiles(input: ProjectSaveFilesInput): Promise<void>;
}

export function desktopFactoryHost(): FactoryHost {
  return {
    chooseFolder: () => window.brewbot.projects.chooseFolder(),
    initFolder: (input) => window.brewbot.projects.initFolder(input),
    create: (input) => window.brewbot.projects.create(input),
    attachFolder: (input) => window.brewbot.projects.attachFolder(input),
    list: () => window.brewbot.projects.list(),
    unassignedWork: () => window.brewbot.projects.unassignedWork(),
    update: (input) => window.brewbot.projects.update(input),
    archive: (input) => window.brewbot.projects.archive(input),
    overview: () => window.brewbot.projects.overview(),
    activity: (input) => window.brewbot.projects.activity(input),
    review: (input) => window.brewbot.projects.review(input),
    approve: (input) => window.brewbot.projects.approve(input),
    sendBack: (input) => window.brewbot.projects.sendBack(input),
    replan: (input) => window.brewbot.projects.replan(input),
    worktreeSize: (input) => window.brewbot.projects.worktreeSize(input),
    removeWorktree: (input) => window.brewbot.projects.removeWorktree(input),
    stopTask: (input) => window.brewbot.projects.stopTask(input),
    resumeTask: (input) => window.brewbot.projects.resumeTask(input),
    openFile: (input) => window.brewbot.projects.openFile(input),
    listFiles: (input) => window.brewbot.projects.listFiles(input),
    readFile: (input) => window.brewbot.projects.readFile(input),
    saveFiles: (input) => window.brewbot.projects.saveFiles(input),
  };
}
