import { Effect, Result } from "effect";
import type { ProjectGit } from "../project-git/project-git";
import type { ProjectStore } from "./project-store";

const PAGE = 200;

export async function removeChannelWorktrees(
  store: ProjectStore,
  git: Pick<ProjectGit, "closeTask">,
  channelId: string,
  onFailure: (detail: { channelId: string; branch: string; error: unknown }) => void,
): Promise<void> {
  const project = store.get(channelId);
  if (project === null) return;
  for (let offset = 0; ; offset += PAGE) {
    const runs = store.runsPage(channelId, PAGE, offset);
    for (const run of runs) {
      if (run.worktreePath === "") continue;
      const outcome = await Effect.runPromise(
        Effect.result(
          git.closeTask(
            { root: project.rootPath, path: run.worktreePath, branch: run.branch, baseSha: run.baseSha },
            { root: project.rootPath, mainBranch: project.mainBranch, keepBranch: true },
          ),
        ),
      );
      if (Result.isFailure(outcome)) onFailure({ channelId, branch: run.branch, error: outcome.failure });
    }
    if (runs.length < PAGE) return;
  }
}
