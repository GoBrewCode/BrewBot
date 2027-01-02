import { readdir, realpath, stat } from "node:fs/promises";
import { basename, isAbsolute, join } from "node:path";
import { WORKSPACE_IMPORT_FILE_LIMIT } from "@brewbot/contracts/ipc";
import { Effect, Option, Schema } from "effect";
import { isPathInside } from "../storage/path-containment";
import { type HarnessDatabaseReport, readHarnessDatabase } from "./harness-database";

export const WORKSPACE_IMPORT_LARGE_FILE_BYTES = 1024 * 1024;

export const PROJECTS_PATH = join("InvertedPyramid", "1.Codebase", "projects");
const CODE_PATH = "projects";
const SKILLS_PATH = join("InvertedPyramid", "3.Prose", "skills");
const UNSELECTED_ROLES: readonly string[] = ["vendor", "archive"];
const SKIPPED_NAMES = new Set(["node_modules", ".git", "graphify-out", ".env"]);

export class WorkspaceImportRefused extends Schema.TaggedError<WorkspaceImportRefused>()("WorkspaceImportRefused", {
  reason: Schema.Literals(["not-a-folder", "not-a-workspace"]),
}) {}

export interface WorkspaceFile {
  path: string;
  size: number;
  tooLarge: boolean;
}

export interface WorkspaceProject {
  name: string;
  codeFolder: string | null;
  map: WorkspaceFile[];
  docs: WorkspaceFile[];
  plans: WorkspaceFile[];
}

export interface WorkspaceSkill {
  role: string;
  name: string;
  path: string;
  selectedByDefault: boolean;
}

export interface WorkspaceInventory {
  root: string;
  projects: WorkspaceProject[];
  skills: WorkspaceSkill[];
  truncated: boolean;
  harness: HarnessDatabaseReport;
}

interface Scan {
  readonly root: string;
  readonly visited: Set<string>;
  count: number;
  truncated: boolean;
}

const optional = <A>(run: () => Promise<A>) =>
  Effect.tryPromise({ try: run, catch: (cause) => cause }).pipe(Effect.option, Effect.map(Option.getOrUndefined));

export const skipped = (name: string) =>
  SKIPPED_NAMES.has(name) ||
  name.startsWith(".env.") ||
  name.startsWith("id_rsa") ||
  name.startsWith("id_ed25519") ||
  name.endsWith(".pem") ||
  name.endsWith(".key");

const countFile = (scan: Scan) => {
  if (scan.count < WORKSPACE_IMPORT_FILE_LIMIT) {
    scan.count += 1;
    return true;
  }
  scan.truncated = true;
  return false;
};

const insideRoot = (scan: Scan, path: string | undefined): path is string =>
  path !== undefined && isPathInside(scan.root, path);

const walkFolder = (scan: Scan, folder: string, relative: string): Effect.Effect<WorkspaceFile[]> =>
  Effect.gen(function* () {
    const real = yield* optional(() => realpath(folder));
    if (!insideRoot(scan, real) || scan.visited.has(real)) return [];
    scan.visited.add(real);
    const names = (yield* optional(() => readdir(real))) ?? [];
    const files: WorkspaceFile[] = [];
    for (const name of names.sort()) {
      if (scan.truncated) break;
      if (skipped(name)) continue;
      const childPath = join(real, name);
      const childRelative = `${relative}/${name}`;
      const target = yield* optional(() => realpath(childPath));
      if (!insideRoot(scan, target) || skipped(basename(target))) continue;
      const entry = yield* optional(() => stat(target));
      if (entry === undefined) continue;
      if (entry.isDirectory()) {
        files.push(...(yield* walkFolder(scan, childPath, childRelative)));
      } else if (entry.isFile() && countFile(scan)) {
        files.push({ path: childRelative, size: entry.size, tooLarge: entry.size > WORKSPACE_IMPORT_LARGE_FILE_BYTES });
      }
    }
    return files;
  });

const listSkills = Effect.fn("WorkspaceImport.skills")(function* (scan: Scan) {
  const skills: WorkspaceSkill[] = [];
  const roles = (yield* optional(() => readdir(join(scan.root, SKILLS_PATH)))) ?? [];
  for (const role of roles.sort()) {
    if (skipped(role)) continue;
    const roleFolder = join(scan.root, SKILLS_PATH, role);
    const names = (yield* optional(() => readdir(roleFolder))) ?? [];
    for (const name of names.sort()) {
      if (skipped(name) || scan.truncated) continue;
      const file = join(roleFolder, name, "SKILL.md");
      const target = yield* optional(() => realpath(file));
      if (!insideRoot(scan, target)) continue;
      const entry = yield* optional(() => stat(target));
      if (entry === undefined || !entry.isFile() || !countFile(scan)) continue;
      skills.push({
        role,
        name,
        path: `${SKILLS_PATH}/${role}/${name}/SKILL.md`,
        selectedByDefault: !UNSELECTED_ROLES.includes(role),
      });
    }
  }
  return skills;
});

const folderNames = Effect.fn("WorkspaceImport.folderNames")(function* (folder: string) {
  const names: string[] = [];
  for (const name of (yield* optional(() => readdir(folder))) ?? []) {
    if (skipped(name)) continue;
    const entry = yield* optional(() => stat(join(folder, name)));
    if (entry?.isDirectory()) names.push(name);
  }
  return names;
});

const listProjects = Effect.fn("WorkspaceImport.projects")(function* (scan: Scan) {
  const projects: WorkspaceProject[] = [];
  const documented = yield* folderNames(join(scan.root, PROJECTS_PATH));
  const withCode = yield* folderNames(join(scan.root, CODE_PATH));
  for (const name of [...new Set([...documented, ...withCode])].sort()) {
    const documents = (sub: string) =>
      walkFolder(scan, join(scan.root, PROJECTS_PATH, name, sub), `${PROJECTS_PATH}/${name}/${sub}`);
    projects.push({
      name,
      codeFolder: (yield* optional(() => realpath(join(scan.root, CODE_PATH, name)))) ?? null,
      map: yield* documents("map"),
      docs: yield* documents("docs"),
      plans: yield* documents("plans"),
    });
  }
  return projects;
});

export const readWorkspaceInventory = Effect.fn("WorkspaceImport.read")(function* (folder: string) {
  if (!isAbsolute(folder)) return yield* Effect.fail(new WorkspaceImportRefused({ reason: "not-a-folder" }));
  const root = yield* optional(() => realpath(folder));
  const rootEntry = root === undefined ? undefined : yield* optional(() => stat(root));
  if (root === undefined || rootEntry === undefined || !rootEntry.isDirectory())
    return yield* Effect.fail(new WorkspaceImportRefused({ reason: "not-a-folder" }));
  const projectsEntry = yield* optional(() => stat(join(root, PROJECTS_PATH)));
  const databaseEntry = yield* optional(() => stat(join(root, "harness", "harness.db")));
  const isWorkspace = projectsEntry?.isDirectory() === true || databaseEntry?.isFile() === true;
  if (!isWorkspace) return yield* Effect.fail(new WorkspaceImportRefused({ reason: "not-a-workspace" }));
  const scan: Scan = { root, visited: new Set([root]), count: 0, truncated: false };
  const projects = yield* listProjects(scan);
  const skills = yield* listSkills(scan);
  const harness = yield* readHarnessDatabase(root, new Set(projects.map((project) => project.name)));
  return { root, projects, skills, truncated: scan.truncated, harness } satisfies WorkspaceInventory;
});
