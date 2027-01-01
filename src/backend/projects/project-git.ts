import type { ProjectGitState } from "@brewbot/contracts/ipc";

export interface ProjectGitInspector {
  inspect(folder: string): Promise<ProjectGitState>;
  init(folder: string): Promise<void>;
  hasBranch(folder: string, branch: string): Promise<boolean>;
}
