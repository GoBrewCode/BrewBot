import type { ProjectGitState } from "@brewbot/contracts/ipc";
import { Effect } from "effect";
import type { ProjectGit } from "../../backend/project-git/project-git";
import type { ProjectGitInspector } from "../../backend/projects/project-git";

export function projectGitInspector(git: Pick<ProjectGit, "inspect" | "init" | "hasBranch">): ProjectGitInspector {
  return {
    async inspect(folder: string): Promise<ProjectGitState> {
      const state = await Effect.runPromise(git.inspect(folder));
      if (state.bare) return { kind: "bare" };
      if (!state.git) return { kind: "notGit" };
      return {
        kind: "git",
        root: state.root,
        mainRoot: state.mainRoot,
        isRoot: state.isRoot,
        isLinkedWorktree: state.isLinkedWorktree,
        defaultBranch: state.defaultBranch,
        hasRemote: state.hasRemote,
        hasCommits: state.hasCommits,
      };
    },
    async init(folder: string): Promise<void> {
      await Effect.runPromise(git.init(folder));
    },
    async hasBranch(folder: string, branch: string): Promise<boolean> {
      return Effect.runPromise(git.hasBranch(folder, branch));
    },
  };
}
