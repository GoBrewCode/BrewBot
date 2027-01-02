import type {
  ProjectFolderChoice,
  ProjectGitState,
  ProjectMode,
  ProjectOverview,
  ProjectSummary,
} from "@brewbot/contracts/ipc";

export type ProjectOverviewOf = (channelId: string) => ProjectOverview | undefined;

export type ProjectFolderStep = "init" | "root" | "bare" | "form";

export interface ProjectForm {
  name: string;
  mainBranch: string;
  mode: ProjectMode;
  memberAgentIds: string[];
  leadAgentId: string | null;
  keepInstructions: boolean;
}

const PATH_LIMIT = 40;
const FALLBACK_BRANCH = "main";
const FACE_LIMIT = 6;
const HOME_PREFIX = /^(\/Users\/[^/]+|\/home\/[^/]+|[A-Za-z]:\\Users\\[^\\]+)(?=[\\/]|$)/;

export function shortPath(path: string): string {
  const home = path.replace(HOME_PREFIX, "~");
  if (home.length <= PATH_LIMIT) return home;
  const parts = home.split(/[\\/]/).filter((part) => part.length > 0);
  return `…/${parts.slice(-2).join("/")}`;
}

export function facesOf<T>(
  ids: readonly string[],
  lookup: (id: string) => T | undefined,
): { shown: T[]; more: number } {
  const known = ids.flatMap((id) => {
    const found = lookup(id);
    return found === undefined ? [] : [found];
  });
  return { shown: known.slice(0, FACE_LIMIT), more: Math.max(0, known.length - FACE_LIMIT) };
}

export function needsYouOf(overview: ProjectOverview | undefined): number {
  return overview?.needsYou ?? 0;
}

export function workingCountOf(overviews: readonly ProjectOverview[]): number {
  return new Set(
    overviews.flatMap((overview) => overview.agents.filter((agent) => agent.running > 0).map((agent) => agent.agentId)),
  ).size;
}

export function doneTodayOf(overviews: readonly ProjectOverview[]): number | null {
  const counts = overviews.flatMap((overview) => (overview.doneToday === null ? [] : [overview.doneToday]));
  return counts.length === 0 ? null : counts.reduce((sum, count) => sum + count, 0);
}

export function sortProjects(projects: readonly ProjectSummary[], overviewOf: ProjectOverviewOf): ProjectSummary[] {
  return [...projects].sort((a, b) => needsYouOf(overviewOf(b.channelId)) - needsYouOf(overviewOf(a.channelId)));
}

export function filterProjects(
  projects: readonly ProjectSummary[],
  query: string,
  needsOnly: boolean,
  overviewOf: ProjectOverviewOf,
): ProjectSummary[] {
  const needle = query.trim().toLocaleLowerCase();
  return projects.filter(
    (project) =>
      (needle === "" || project.name.toLocaleLowerCase().includes(needle)) &&
      (!needsOnly || needsYouOf(overviewOf(project.channelId)) > 0),
  );
}

export function modeOf(value: string): ProjectMode | null {
  return value === "simple" || value === "slpc" ? value : null;
}

export function folderStep(git: ProjectGitState): ProjectFolderStep {
  if (git.kind === "notGit") return "init";
  if (git.kind === "bare" || git.mainRoot === null) return "bare";
  return git.isLinkedWorktree || !git.isRoot ? "root" : "form";
}

export function repoRootOf(choice: ProjectFolderChoice): string {
  return choice.git.kind === "git" ? (choice.git.mainRoot ?? choice.path) : choice.path;
}

export function defaultMainBranch(choice: ProjectFolderChoice): string {
  return choice.git.kind === "git" ? (choice.git.defaultBranch ?? FALLBACK_BRANCH) : FALLBACK_BRANCH;
}

export function formReady(form: ProjectForm): boolean {
  return (
    form.name.trim().length > 0 &&
    form.mainBranch.trim().length > 0 &&
    form.memberAgentIds.length > 0 &&
    form.leadAgentId !== null &&
    form.memberAgentIds.includes(form.leadAgentId)
  );
}
