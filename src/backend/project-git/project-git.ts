import { existsSync } from "node:fs";
import { lstat, mkdir, readFile, realpath, rm } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { Effect, Result } from "effect";
import type { ProcessLaunch } from "../processes/process-launch";
import { launchedProcessOutput } from "../processes/process-launch-output";
import {
  BOT_EMAIL,
  COMMIT_MESSAGE_MAX,
  CONFLICT_MARKER,
  type CommandTarget,
  type ConfineTest,
  type DiffEntry,
  dirSize,
  EMPTY_TREE_ATTRIBUTES,
  GIT_MAX_BUFFER_BYTES,
  GIT_TIMEOUT_MS,
  gitEnv,
  gitFailure,
  installedAttrSource,
  linkedGitDir,
  NETWORK_TIMEOUT_MS,
  ownedTaskPath,
  PATCH_FILE_BYTES,
  PATCH_READ_BYTES,
  PATCH_TOTAL_BYTES,
  PERSON_EDIT,
  PERSON_EDIT_TRAILER,
  PROGRAM_KEYS,
  parseCommits,
  parseDiffEntries,
  pushFailure,
  resolveFolder,
  runTestCommand,
  safeAuthor,
  safeId,
  safeRef,
  shellTarget,
  slugify,
  TEST_TIMEOUT_MS,
  testEnvironment,
} from "./project-git-core";
import { type ProjectGitCode, type ProjectGitError, projectGitError, redact } from "./project-git-errors";

export interface ProjectGitTask {
  readonly root: string;
  readonly path: string;
  readonly branch: string;
  readonly baseSha: string;
}

export interface OpenTaskInput {
  readonly root: string;
  readonly mainBranch: string;
  readonly projectId: string;
  readonly itemId: string;
  readonly title: string;
}

export interface LandInput {
  readonly root: string;
  readonly mainBranch: string;
  readonly task: ProjectGitTask;
  readonly approvedSha: string;
  readonly testCommand: string | null;
  readonly push: boolean;
}

export interface MergeMainResult {
  readonly status: "clean" | "conflict";
  readonly files: readonly string[];
}

export type TestTaskResult =
  | { readonly status: "passed" }
  | { readonly status: "failed"; readonly log: string }
  | { readonly status: "timeout" }
  | { readonly status: "aborted" }
  | { readonly status: "unavailable" };

export interface LandResult {
  readonly status: "pushed" | "updated" | "tested";
  readonly sha: string;
}

interface GitOptions {
  readonly code?: ProjectGitCode;
  readonly timeoutMs?: number;
  readonly maxBuffer?: number;
}

const landLocks = new Map<string, Promise<unknown>>();
const worktreeLocks = new Map<string, Promise<unknown>>();

function serial<A>(
  locks: Map<string, Promise<unknown>>,
  key: string,
  run: Effect.Effect<A, ProjectGitError>,
): Effect.Effect<A, ProjectGitError> {
  return Effect.promise(() => {
    const previous = locks.get(key) ?? Promise.resolve();
    const next = previous.then(() => Effect.runPromise(Effect.result(run)));
    locks.set(
      key,
      next.catch(() => undefined),
    );
    return next;
  }).pipe(
    Effect.flatMap((result) =>
      Result.isFailure(result) ? Effect.fail(result.failure) : Effect.succeed(result.success),
    ),
  );
}

const NOT_A_REPOSITORY = /not a git repository/i;

const splitLines = (out: string | null): string[] =>
  out === null ? [] : out.split("\n").filter((line) => line !== "");

export function projectGit({
  launch,
  dataRoot,
  testTimeoutMs = TEST_TIMEOUT_MS,
  attrSource: attrSource_,
  confine,
}: {
  readonly launch: ProcessLaunch;
  readonly dataRoot: string;
  readonly testTimeoutMs?: number;
  readonly attrSource?: boolean;
  readonly confine?: ConfineTest;
}) {
  const attrSource = attrSource_ ?? installedAttrSource();
  const gitRaw = (cwd: string, args: readonly string[], options: GitOptions = {}) =>
    launchedProcessOutput(launch, {
      command: "git",
      args,
      cwd,
      env: gitEnv(),
      timeoutMs: options.timeoutMs ?? GIT_TIMEOUT_MS,
      maxBuffer: options.maxBuffer ?? GIT_MAX_BUFFER_BYTES,
    });

  const git = (cwd: string, args: readonly string[], options: GitOptions = {}) =>
    gitRaw(cwd, ["--literal-pathspecs", ...args], options).pipe(
      Effect.mapError((failure) => gitFailure(failure.cause, options.code)),
      Effect.map(({ stdout }) => stdout),
    );

  const noHooks = join(dataRoot, "no-hooks");
  const hooksOff = ["-c", `core.hooksPath=${noHooks}`, "-c", "core.fsmonitor=false"];

  const commonDirOf = (root: string) =>
    Effect.flatMap(tryGit(root, ["rev-parse", "--path-format=absolute", "--git-common-dir"]), (common) =>
      common === null ? Effect.fail(projectGitError("worktreeLink")) : realOf(common),
    );

  const taskGit = (task: Pick<ProjectGitTask, "root" | "path">, args: readonly string[], options: GitOptions = {}) =>
    Effect.gen(function* () {
      const common = yield* commonDirOf(task.root);
      if (!(yield* Effect.promise(() => linkedGitDir(task.path, common))))
        return yield* Effect.fail(projectGitError("worktreeLink"));
      return yield* hookless(task.path, args, options);
    });

  const hookless = (cwd: string, args: readonly string[], options: GitOptions = {}) =>
    Effect.gen(function* () {
      yield* Effect.promise(() => mkdir(noHooks, { recursive: true }).catch(() => undefined));
      return yield* git(cwd, [...hooksOff, ...args], options);
    });

  const tryGit = (cwd: string, args: readonly string[]) =>
    Effect.map(Effect.result(git(cwd, args)), (result) =>
      Result.isSuccess(result) ? result.success.trim() || null : null,
    );

  const holds = (cwd: string, args: readonly string[]) => Effect.map(Effect.result(git(cwd, args)), Result.isSuccess);

  const realOf = (path: string) => Effect.promise(() => realpath(path).catch(() => path));

  const repoKey = (root: string) =>
    Effect.flatMap(tryGit(root, ["rev-parse", "--path-format=absolute", "--git-common-dir"]), (common) =>
      realOf(common ?? root),
    );

  const withRepo = <A>(root: string, locks: Map<string, Promise<unknown>>, run: Effect.Effect<A, ProjectGitError>) =>
    Effect.flatMap(repoKey(root), (key) => serial(locks, key, run));

  const chooseRemote = (root: string, mainBranch: string) =>
    Effect.gen(function* () {
      const remotes = splitLines(yield* tryGit(root, ["remote"]));
      if (remotes.length === 0) return null;
      const configured = yield* tryGit(root, ["config", "--get", `branch.${mainBranch}.remote`]);
      if (configured !== null && remotes.includes(configured)) return configured;
      if (remotes.includes("origin")) return "origin";
      const only = remotes[0];
      if (remotes.length === 1 && only !== undefined) return only;
      return yield* Effect.fail(projectGitError("remoteAmbiguous"));
    });

  const registeredWorktrees = (root: string) =>
    Effect.gen(function* () {
      const listed = splitLines(yield* tryGit(root, ["worktree", "list", "--porcelain"]))
        .filter((line) => line.startsWith("worktree "))
        .map((line) => line.slice("worktree ".length));
      return yield* Effect.all(listed.map(realOf));
    });

  const assertOwnedTask = (root: string, path: string) =>
    Effect.gen(function* () {
      const owned = yield* Effect.promise(() => ownedTaskPath(dataRoot, path));
      if (!owned) return yield* Effect.fail(projectGitError("invalidName"));
      const exists = yield* Effect.promise(() =>
        lstat(path).then(
          () => true,
          () => false,
        ),
      );
      if (!exists) return;
      const real = yield* realOf(path);
      const registered = yield* registeredWorktrees(root);
      if (!registered.includes(real)) return yield* Effect.fail(projectGitError("invalidName"));
    });

  const usableFolder = (folder: string) =>
    Effect.tryPromise({
      try: () => resolveFolder(folder, dataRoot),
      catch: () => projectGitError("noFolder"),
    });

  const defaultBranchOf = (mainRoot: string) =>
    Effect.gen(function* () {
      for (const remote of splitLines(yield* tryGit(mainRoot, ["remote"]))) {
        const head = yield* tryGit(mainRoot, ["symbolic-ref", "--short", "-q", `refs/remotes/${remote}/HEAD`]);
        if (head?.startsWith(`${remote}/`)) return head.slice(remote.length + 1);
      }
      for (const name of ["main", "master"]) {
        if (yield* holds(mainRoot, ["show-ref", "--verify", "--quiet", `refs/heads/${name}`])) return name;
      }
      return (yield* tryGit(mainRoot, ["symbolic-ref", "--short", "-q", "HEAD"])) ?? "main";
    });

  const mainWorktreeOf = (path: string) =>
    Effect.gen(function* () {
      const listed = yield* tryGit(path, ["worktree", "list", "--porcelain"]);
      const first = (listed ?? "").split("\n\n")[0]?.split("\n") ?? [];
      if (first.includes("bare")) return null;
      const line = first.find((item) => item.startsWith("worktree "));
      return line === undefined ? null : yield* realOf(line.slice("worktree ".length));
    });

  const inspect = (folder: string) =>
    Effect.gen(function* () {
      const path = yield* usableFolder(folder);
      const probe = yield* Effect.result(git(path, ["rev-parse", "--is-bare-repository"]));
      if (Result.isFailure(probe)) {
        if (NOT_A_REPOSITORY.test(probe.failure.log)) return { git: false as const, bare: false as const };
        return yield* Effect.fail(probe.failure);
      }
      if (probe.success.trim() === "true") return { git: false as const, bare: true as const };
      const top = (yield* git(path, ["rev-parse", "--show-toplevel"])).trim();
      const gitDir = (yield* git(path, ["rev-parse", "--path-format=absolute", "--git-dir"])).trim();
      const commonDir = (yield* git(path, ["rev-parse", "--path-format=absolute", "--git-common-dir"])).trim();
      const linked = gitDir !== commonDir;
      const realTop = yield* realOf(top);
      const mainRoot = linked ? yield* mainWorktreeOf(path) : realTop;
      const hasRemote = splitLines(yield* tryGit(path, ["remote"])).length > 0;
      const hasCommits = yield* holds(path, ["rev-parse", "--verify", "-q", "HEAD"]);
      return {
        git: true as const,
        bare: false as const,
        root: realTop,
        isRoot: realTop === path,
        isLinkedWorktree: linked,
        mainRoot,
        defaultBranch: mainRoot === null ? null : yield* defaultBranchOf(mainRoot),
        hasRemote,
        hasCommits,
      };
    });

  const hasBranch = (folder: string, branch: string) =>
    holds(folder, ["show-ref", "--verify", "--quiet", `refs/heads/${branch}`]);

  const identityArgs = (cwd: string) =>
    Effect.map(tryGit(cwd, ["config", "user.email"]), (email): string[] =>
      email === null ? ["-c", "user.name=BrewBot", "-c", "user.email=brewbot@localhost"] : [],
    );

  const init = (folder: string) =>
    Effect.gen(function* () {
      const path = yield* usableFolder(folder);
      yield* git(path, ["init", "-b", "main"]);
      const identity = yield* identityArgs(path);
      yield* git(path, [...identity, "commit", "--allow-empty", "-m", "Start project"]);
      return { root: path };
    });

  const baseOf = (root: string, branch: string, mainBranch: string) =>
    Effect.gen(function* () {
      const key = `branch.${branch}.brewbotbase`;
      const stored = yield* tryGit(root, ["config", "--get", key]);
      if (stored !== null) return stored;
      const remote = yield* chooseRemote(root, mainBranch);
      const remoteRef = remote === null ? null : `refs/remotes/${remote}/${mainBranch}`;
      const remoteExists = remoteRef !== null && (yield* holds(root, ["rev-parse", "--verify", "-q", remoteRef]));
      const mainRef = remoteExists && remoteRef !== null ? remoteRef : `refs/heads/${mainBranch}`;
      const recovered = yield* tryGit(root, ["merge-base", branch, mainRef]);
      if (recovered === null) return yield* Effect.fail(projectGitError("worktreeFailed"));
      yield* git(root, ["config", key, recovered]);
      return recovered;
    });

  const findTaskBranch = (root: string, itemId: string) =>
    Effect.map(tryGit(root, ["for-each-ref", "--format=%(refname:short)", `refs/heads/task/${itemId}-*`]), (out) => {
      const found = splitLines(out);
      return found.length === 1 ? (found[0] ?? null) : null;
    });

  const openTask = (input: OpenTaskInput) =>
    withRepo(
      input.root,
      worktreeLocks,
      Effect.gen(function* () {
        if (!safeRef(input.mainBranch) || !safeId(input.projectId) || !safeId(input.itemId))
          return yield* Effect.fail(projectGitError("invalidName"));
        yield* git(input.root, ["rev-parse", "--git-dir"], { code: "notGit" });
        const root = yield* realOf(input.root);
        const path = join(dataRoot, input.projectId, input.itemId);
        const prefix = `task/${input.itemId}-`;

        const existing = yield* Effect.map(
          Effect.result(taskGit({ root, path }, ["rev-parse", "--abbrev-ref", "HEAD"])),
          (result) => (Result.isSuccess(result) ? result.success.trim() || null : null),
        );
        if (existing !== null) {
          if (!existing.startsWith(prefix)) return yield* Effect.fail(projectGitError("worktreeFailed"));
          const baseSha = yield* baseOf(input.root, existing, input.mainBranch);
          return { root, path, branch: existing, baseSha, offline: false };
        }
        yield* Effect.promise(() => mkdir(dirname(path), { recursive: true }));

        const leftover = yield* findTaskBranch(input.root, input.itemId);
        if (leftover !== null) {
          const baseSha = yield* baseOf(input.root, leftover, input.mainBranch);
          yield* hookless(input.root, ["worktree", "add", path, leftover], { code: "worktreeFailed" });
          return { root, path, branch: leftover, baseSha, offline: false };
        }

        const remote = yield* chooseRemote(input.root, input.mainBranch);
        let offline = false;
        let baseRef = `refs/heads/${input.mainBranch}`;
        if (remote !== null) {
          const fetched = yield* Effect.result(
            git(
              input.root,
              [
                "fetch",
                "--quiet",
                "--no-write-fetch-head",
                remote,
                `+refs/heads/${input.mainBranch}:refs/remotes/${remote}/${input.mainBranch}`,
              ],
              { timeoutMs: NETWORK_TIMEOUT_MS },
            ),
          );
          if (Result.isSuccess(fetched)) baseRef = `refs/remotes/${remote}/${input.mainBranch}`;
          else if (fetched.failure.code === "network") offline = true;
          else return yield* Effect.fail(fetched.failure);
        }

        const baseSha = yield* tryGit(input.root, ["rev-parse", "--verify", "-q", `${baseRef}^{commit}`]);
        if (baseSha === null) return yield* Effect.fail(projectGitError("branchMissing"));
        const branch = `${prefix}${slugify(input.title)}`;
        yield* git(input.root, ["config", `branch.${branch}.brewbotbase`, baseSha]);
        yield* hookless(input.root, ["worktree", "add", "-b", branch, path, baseSha], { code: "worktreeFailed" });
        return { root, path, branch, baseSha, offline };
      }),
    );

  const diffEntries = (task: ProjectGitTask) =>
    Effect.gen(function* () {
      const flags = ["diff", "-z", "--no-ext-diff", "--no-textconv", "-M"];
      const names = yield* taskGit(task, [...flags, "--name-status", task.baseSha, "HEAD"]);
      const stats = yield* taskGit(task, [...flags, "--numstat", task.baseSha, "HEAD"]);
      return parseDiffEntries(names, stats);
    });

  const status = (task: ProjectGitTask) =>
    Effect.gen(function* () {
      yield* refuseMerge(task);
      const dirty = (yield* taskGit(task, ["status", "--porcelain"])).trim() !== "";
      const headSha = (yield* taskGit(task, ["rev-parse", "HEAD"])).trim();
      const commits = Number((yield* taskGit(task, ["rev-list", "--count", `${task.baseSha}..HEAD`])).trim());
      const entries = yield* diffEntries(task);
      return {
        dirty,
        headSha,
        commits,
        files: entries.length,
        added: entries.reduce((sum, entry) => sum + entry.added, 0),
        removed: entries.reduce((sum, entry) => sum + entry.removed, 0),
      };
    });

  const commits = (task: ProjectGitTask) =>
    Effect.gen(function* () {
      const log = yield* taskGit(task, [
        "-c",
        "core.quotePath=false",
        "log",
        "--numstat",
        `--format=%x1e%H%x1f%s%x1f%cI%x1f%(trailers:key=${PERSON_EDIT_TRAILER},valueonly,separator=%x2C)`,
        `${task.baseSha}..HEAD`,
      ]);
      return parseCommits(log);
    });

  const diff = (task: ProjectGitTask) =>
    Effect.gen(function* () {
      const entries = yield* diffEntries(task);
      const files: Array<DiffEntry & { readonly patch: string; readonly tooLarge: boolean }> = [];
      let total = 0;
      for (const entry of entries) {
        let patch = "";
        let tooLarge = false;
        if (!entry.binary) {
          if (total >= PATCH_TOTAL_BYTES) tooLarge = true;
          else {
            const paths = entry.oldPath === null ? [entry.path] : [entry.oldPath, entry.path];
            patch = yield* taskGit(
              task,
              ["diff", "--no-color", "--no-ext-diff", "--no-textconv", "-M", task.baseSha, "HEAD", "--", ...paths],
              { maxBuffer: PATCH_READ_BYTES },
            );
            const size = Buffer.byteLength(patch, "utf8");
            if (size > PATCH_FILE_BYTES || total + size > PATCH_TOTAL_BYTES) {
              tooLarge = true;
              patch = "";
            } else total += size;
          }
        }
        files.push({ ...entry, patch, tooLarge });
      }
      return files;
    });

  const removeMerge = (root: string, mergePath: string) =>
    Effect.gen(function* () {
      const link = yield* Effect.promise(() =>
        lstat(mergePath).then(
          (info) => info.isSymbolicLink(),
          () => false,
        ),
      );
      if (link) return yield* Effect.fail(projectGitError("invalidName"));
      yield* Effect.result(git(root, ["worktree", "remove", "--force", mergePath]));
      yield* Effect.promise(() => rm(mergePath, { recursive: true, force: true }));
      yield* Effect.result(git(root, ["worktree", "prune"]));
    });

  const runTest = (cwd: string, command: string) =>
    Effect.gen(function* () {
      const target = confine?.(shellTarget(command), cwd) ?? null;
      if (target === null) return yield* Effect.fail(projectGitError("testUnconfined"));
      const outcome = yield* Effect.promise(() => runTestCommand(cwd, target, testTimeoutMs, testEnvironment()));
      if (outcome.status === "passed") return;
      if (outcome.status === "timeout") return yield* Effect.fail(projectGitError("timeout"));
      if (outcome.status === "aborted") return yield* Effect.fail(projectGitError("timeout"));
      return yield* Effect.fail(projectGitError("testFailed", [], outcome.output));
    });

  const mainHolder = (root: string, mainBranch: string) =>
    Effect.gen(function* () {
      const entries = (yield* git(root, ["worktree", "list", "--porcelain"]))
        .split("\n\n")
        .map((block) => {
          const lines = block.split("\n");
          return {
            path: (lines[0] ?? "").replace(/^worktree /, ""),
            branch: lines.includes(`branch refs/heads/${mainBranch}`),
          };
        })
        .filter((entry) => entry.path !== "");
      const mainWorktree = entries[0];
      const holder = entries.find((entry) => entry.branch);
      if (holder === undefined || mainWorktree === undefined) return "none" as const;
      const same = (yield* realOf(holder.path)) === (yield* realOf(mainWorktree.path));
      return same ? ("root" as const) : ("other" as const);
    });

  const rootClean = (root: string, mainBranch: string, expectedHead: string) =>
    Effect.gen(function* () {
      if ((yield* hookless(root, ["status", "--porcelain"])).trim() !== "") return false;
      if ((yield* tryGit(root, ["rev-parse", "HEAD"])) !== expectedHead) return false;
      if ((yield* tryGit(root, ["symbolic-ref", "-q", "HEAD"])) !== `refs/heads/${mainBranch}`) return false;
      for (const name of ["MERGE_HEAD", "CHERRY_PICK_HEAD", "REVERT_HEAD", "rebase-merge", "rebase-apply"]) {
        const rel = yield* tryGit(root, ["rev-parse", "--git-path", name]);
        if (rel !== null && (yield* Effect.sync(() => existsSync(resolve(root, rel))))) return false;
      }
      return true;
    });

  const landOnce = (input: LandInput, mergePath: string, remote: string | null) =>
    Effect.gen(function* () {
      const root = input.root;
      yield* refuseMerge(input.task);
      const head = (yield* taskGit(input.task, ["rev-parse", "HEAD"])).trim();
      if (head !== input.approvedSha) return yield* Effect.fail(projectGitError("staleApproval"));
      if ((yield* taskGit(input.task, ["status", "--porcelain"])).trim() !== "")
        return yield* Effect.fail(projectGitError("dirty"));

      if (remote !== null)
        yield* withRepo(
          root,
          worktreeLocks,
          git(
            root,
            [
              "fetch",
              "--quiet",
              "--no-write-fetch-head",
              remote,
              `+refs/heads/${input.mainBranch}:refs/remotes/${remote}/${input.mainBranch}`,
            ],
            {
              timeoutMs: NETWORK_TIMEOUT_MS,
            },
          ),
        );
      const targetRef =
        remote !== null ? `refs/remotes/${remote}/${input.mainBranch}` : `refs/heads/${input.mainBranch}`;
      const targetSha = yield* tryGit(root, ["rev-parse", "--verify", "-q", `${targetRef}^{commit}`]);
      if (targetSha === null) return yield* Effect.fail(projectGitError("branchMissing"));
      const ahead = yield* tryGit(root, ["rev-list", "--count", `${targetSha}..${input.approvedSha}`]);
      if (ahead === "0") return yield* Effect.fail(projectGitError("nothingToLand"));
      const holder = remote === null ? yield* mainHolder(root, input.mainBranch) : ("none" as const);
      if (holder === "other") return yield* Effect.fail(projectGitError("mainCheckedOut"));
      if (holder === "root" && !(yield* rootClean(root, input.mainBranch, targetSha)))
        return yield* Effect.fail(projectGitError("rootDirty"));

      yield* withRepo(
        root,
        worktreeLocks,
        Effect.gen(function* () {
          yield* removeMerge(root, mergePath);
          yield* Effect.promise(() => mkdir(dirname(mergePath), { recursive: true }));
          yield* hookless(root, ["worktree", "add", "--detach", mergePath, targetSha], { code: "worktreeFailed" });
        }),
      );

      const identity = yield* identityArgs(mergePath);
      const attributeArgs = yield* mergeAttributeArgs({ ...input.task, path: mergePath });
      const merged = yield* Effect.result(
        hookless(mergePath, [
          ...attributeArgs,
          ...identity,
          "merge",
          "--no-ff",
          "--no-edit",
          "-m",
          `Merge ${input.task.branch}`,
          input.approvedSha,
        ]),
      );
      if (Result.isFailure(merged)) {
        const unmerged = yield* Effect.result(git(mergePath, ["diff", "--name-only", "--diff-filter=U"]));
        const files = Result.isSuccess(unmerged) ? splitLines(unmerged.success) : [];
        if (files.length === 0) return yield* Effect.fail(merged.failure);
        yield* Effect.result(hookless(mergePath, ["merge", "--abort"]));
        return yield* Effect.fail(projectGitError("conflict", files));
      }

      const newSha = (yield* git(mergePath, ["rev-parse", "HEAD"])).trim();
      if (input.testCommand !== null && input.testCommand.trim() !== "") yield* runTest(mergePath, input.testCommand);
      const afterTest = (yield* git(mergePath, ["rev-parse", "HEAD"])).trim();
      if (afterTest !== newSha)
        return yield* Effect.fail(
          projectGitError("failed", [], "The tests changed the merged commit. Nothing was pushed."),
        );
      if (!input.push) return { status: "tested" as const, sha: newSha };

      if (remote === null && holder === "root") {
        if (!(yield* rootClean(root, input.mainBranch, targetSha)))
          return yield* Effect.fail(projectGitError("rootDirty"));
        const merged = yield* Effect.result(hookless(root, ["merge", "--ff-only", newSha]));
        const head = yield* tryGit(root, ["rev-parse", "HEAD"]);
        if (head === newSha) return { status: "updated" as const, sha: newSha };
        if (Result.isFailure(merged)) return yield* Effect.fail(merged.failure);
        return yield* Effect.fail(projectGitError("failed"));
      }
      if (remote === null) {
        yield* hookless(root, ["update-ref", `refs/heads/${input.mainBranch}`, newSha, targetSha]);
        return { status: "updated" as const, sha: newSha };
      }
      if (Result.isSuccess(yield* Effect.result(gitRaw(mergePath, ["lfs", "version"]))))
        yield* git(mergePath, [...hooksOff, "lfs", "push", remote, newSha], { timeoutMs: NETWORK_TIMEOUT_MS });
      const pushed = yield* Effect.result(
        gitRaw(mergePath, [...hooksOff, "push", "--quiet", remote, `${newSha}:refs/heads/${input.mainBranch}`], {
          timeoutMs: NETWORK_TIMEOUT_MS,
        }),
      );
      if (Result.isFailure(pushed)) {
        const failure = pushFailure(pushed.failure.cause);
        if (failure === "ahead") return "ahead" as const;
        return yield* Effect.fail(failure);
      }
      return { status: "pushed" as const, sha: newSha };
    });

  const land = (input: LandInput) =>
    withRepo(
      input.root,
      landLocks,
      Effect.gen(function* () {
        if (!safeRef(input.mainBranch)) return yield* Effect.fail(projectGitError("invalidName"));
        yield* assertOwnedTask(input.root, input.task.path);
        const mergePath = join(dirname(input.task.path), "_merge");
        const remote = yield* chooseRemote(input.root, input.mainBranch);
        for (let attempt = 0; ; attempt += 1) {
          const outcome = yield* Effect.ensuring(
            landOnce(input, mergePath, remote),
            Effect.result(removeMerge(input.root, mergePath)),
          );
          if (outcome !== "ahead") return outcome;
          if (attempt >= 2) return yield* Effect.fail(projectGitError("failed"));
        }
      }),
    );

  const closeTask = (
    task: ProjectGitTask,
    options: {
      readonly root: string;
      readonly mainBranch: string;
      readonly force?: boolean;
      readonly keepBranch?: boolean;
    },
  ) =>
    withRepo(
      options.root,
      worktreeLocks,
      Effect.gen(function* () {
        yield* assertOwnedTask(options.root, task.path);
        const exists = yield* Effect.promise(() =>
          lstat(task.path).then(
            () => true,
            () => false,
          ),
        );
        if (exists && (yield* taskGit(task, ["status", "--porcelain"])).trim() !== "" && options.force !== true)
          return yield* Effect.fail(projectGitError("dirty"));
        const remote = yield* chooseRemote(options.root, options.mainBranch);
        const mainRefs = [
          `refs/heads/${options.mainBranch}`,
          ...(remote === null ? [] : [`refs/remotes/${remote}/${options.mainBranch}`]),
        ];
        let merged = false;
        for (const ref of mainRefs) {
          if (yield* holds(options.root, ["merge-base", "--is-ancestor", task.branch, ref])) merged = true;
        }
        if (!merged && options.force !== true && options.keepBranch !== true)
          return yield* Effect.fail(projectGitError("unmerged"));
        if (exists) {
          yield* Effect.result(git(options.root, ["worktree", "remove", "--force", task.path]));
          yield* Effect.promise(() => rm(task.path, { recursive: true, force: true }));
        }
        yield* Effect.result(git(options.root, ["worktree", "prune"]));
        if (
          options.keepBranch !== true &&
          (yield* holds(options.root, ["show-ref", "--verify", "--quiet", `refs/heads/${task.branch}`]))
        )
          yield* git(options.root, ["branch", "-D", task.branch]);
        return { removed: true as const };
      }),
    );

  const headOf = (task: ProjectGitTask) => Effect.map(taskGit(task, ["rev-parse", "HEAD"]), (sha) => sha.trim());

  const taskHeadOk = (task: ProjectGitTask) =>
    Effect.gen(function* () {
      const headRef = yield* Effect.result(taskGit(task, ["symbolic-ref", "-q", "HEAD"]));
      if (Result.isFailure(headRef) && headRef.failure.code === "worktreeLink")
        return yield* Effect.fail(headRef.failure);
      const head = Result.isSuccess(headRef) ? headRef.success.trim() : null;
      if (head !== `refs/heads/${task.branch}`) return yield* Effect.fail(projectGitError("headMoved"));
    });

  const mergeInProgress = (task: ProjectGitTask) =>
    Effect.gen(function* () {
      const rel = (yield* taskGit(task, ["rev-parse", "--git-path", "MERGE_HEAD"])).trim();
      return existsSync(resolve(task.path, rel));
    });

  const refuseMerge = (task: ProjectGitTask) =>
    Effect.flatMap(mergeInProgress(task), (busy) =>
      busy ? Effect.fail(projectGitError("mergeInProgress")) : Effect.void,
    );

  const unmergedFiles = (task: ProjectGitTask) =>
    Effect.map(taskGit(task, ["-c", "core.quotePath=false", "diff", "-z", "--name-only", "--diff-filter=U"]), (out) =>
      out.split("\0").filter((name) => name !== ""),
    );

  const hasMarkers = (path: string) =>
    Effect.promise(() =>
      readFile(path, "utf8").then(
        (text) => CONFLICT_MARKER.test(text),
        () => false,
      ),
    );

  const isAncestor = (task: ProjectGitTask, sha: string) =>
    Effect.map(Effect.result(taskGit(task, ["merge-base", "--is-ancestor", sha, "HEAD"])), Result.isSuccess);

  const commitWith = (task: ProjectGitTask, authorship: readonly string[], message: string) =>
    Effect.gen(function* () {
      const identity = yield* identityArgs(task.path);
      yield* taskGit(task, [...identity, "commit", "--no-verify", "--quiet", ...authorship, "-m", message]);
      return yield* headOf(task);
    });

  const mergeAttributeArgs = (task: ProjectGitTask) =>
    Effect.gen(function* () {
      if (attrSource) return [EMPTY_TREE_ATTRIBUTES];
      const listed = yield* Effect.result(taskGit(task, ["config", "--get-regexp", PROGRAM_KEYS]));
      if (Result.isFailure(listed)) {
        if (listed.failure.log === "") return [];
        return yield* Effect.fail(listed.failure);
      }
      const programs = listed.success.split("\n").filter((line) => line !== "" && !line.startsWith("filter.lfs."));
      if (programs.length > 0) return yield* Effect.fail(projectGitError("gitTooOld"));
      return [];
    });

  const mergeMain = (task: ProjectGitTask, options: { readonly root: string; readonly mainBranch: string }) =>
    Effect.gen(function* () {
      if (!safeRef(options.mainBranch)) return yield* Effect.fail(projectGitError("invalidName"));
      yield* taskHeadOk(task);
      if (yield* mergeInProgress(task))
        return { status: "conflict", files: yield* unmergedFiles(task) } satisfies MergeMainResult;
      if ((yield* taskGit(task, ["status", "--porcelain"])).trim() !== "")
        return yield* Effect.fail(projectGitError("dirty"));
      const remote = yield* chooseRemote(options.root, options.mainBranch);
      if (remote !== null)
        yield* withRepo(
          options.root,
          worktreeLocks,
          git(
            options.root,
            [
              "fetch",
              "--quiet",
              "--no-write-fetch-head",
              remote,
              `+refs/heads/${options.mainBranch}:refs/remotes/${remote}/${options.mainBranch}`,
            ],
            { timeoutMs: NETWORK_TIMEOUT_MS },
          ),
        );
      const targetRef =
        remote !== null ? `refs/remotes/${remote}/${options.mainBranch}` : `refs/heads/${options.mainBranch}`;
      const target = yield* tryGit(options.root, ["rev-parse", "--verify", "-q", `${targetRef}^{commit}`]);
      if (target === null) return yield* Effect.fail(projectGitError("branchMissing"));
      if (yield* isAncestor(task, target)) return { status: "clean", files: [] } satisfies MergeMainResult;
      const attributeArgs = yield* mergeAttributeArgs(task);
      const identity = yield* identityArgs(task.path);
      const merged = yield* Effect.result(
        taskGit(task, [
          ...attributeArgs,
          ...identity,
          "merge",
          "--no-ff",
          "--no-edit",
          "-m",
          `Merge ${options.mainBranch} into ${task.branch}`,
          target,
        ]),
      );
      if (Result.isSuccess(merged)) return { status: "clean", files: [] } satisfies MergeMainResult;
      const files = yield* unmergedFiles(task);
      if (files.length === 0) return yield* Effect.fail(merged.failure);
      return { status: "conflict", files } satisfies MergeMainResult;
    });

  const commitTask = (task: ProjectGitTask, options: { readonly message: string; readonly author: string }) =>
    Effect.gen(function* () {
      if (!safeAuthor(options.author)) return yield* Effect.fail(projectGitError("invalidName"));
      const author = options.author.trim();
      const message = options.message.replace(/\0/g, "").trim().slice(0, COMMIT_MESSAGE_MAX);
      if (message === "") return yield* Effect.fail(projectGitError("failed"));
      yield* taskHeadOk(task);
      if (yield* mergeInProgress(task)) {
        const marked: string[] = [];
        for (const file of yield* unmergedFiles(task)) if (yield* hasMarkers(join(task.path, file))) marked.push(file);
        if (marked.length > 0) return yield* Effect.fail(projectGitError("conflictMarkers", marked));
        yield* taskGit(task, ["add", "-A"]);
        return yield* commitWith(task, [`--author=${author} <${BOT_EMAIL}>`], message);
      }
      if ((yield* taskGit(task, ["status", "--porcelain"])).trim() === "") return null;
      yield* taskGit(task, ["add", "-A"]);
      return yield* commitWith(task, [`--author=${author} <${BOT_EMAIL}>`], message);
    });

  const commitPersonEdit = (
    task: ProjectGitTask,
    options: { readonly message: string; readonly files: readonly string[] },
  ) =>
    Effect.gen(function* () {
      yield* taskHeadOk(task);
      yield* refuseMerge(task);
      yield* taskGit(task, ["--literal-pathspecs", "add", "--", ...options.files]);
      const staged = yield* taskGit(task, ["diff", "--cached", "--name-only"]);
      if (staged.trim() === "") return null;
      return yield* commitWith(task, ["--trailer", `${PERSON_EDIT_TRAILER}: ${PERSON_EDIT}`], options.message);
    });

  const listFiles = (task: ProjectGitTask) =>
    Effect.map(
      taskGit(task, ["ls-files", "-z", "--cached", "--others", "--exclude-standard", "--deduplicate"]),
      (list) => list.split("\0").filter((path) => path !== ""),
    );

  const testTask = (task: ProjectGitTask, command: string, launchConfined: ConfineTest, signal?: AbortSignal) =>
    Effect.gen(function* () {
      const before = yield* headOf(task);
      const target: CommandTarget | null = launchConfined(shellTarget(command), task.path);
      if (target === null) return { status: "unavailable" } satisfies TestTaskResult;
      const outcome = yield* Effect.promise(() =>
        runTestCommand(task.path, target, testTimeoutMs, testEnvironment(), signal),
      );
      if (outcome.status === "aborted") return { status: "aborted" } satisfies TestTaskResult;
      if ((yield* headOf(task)) !== before)
        return { status: "failed", log: "The test changed the task commit." } satisfies TestTaskResult;
      if (outcome.status === "passed") return { status: "passed" } satisfies TestTaskResult;
      if (outcome.status === "timeout") return { status: "timeout" } satisfies TestTaskResult;
      return { status: "failed", log: redact(outcome.output) } satisfies TestTaskResult;
    });

  const size = (task: ProjectGitTask) =>
    Effect.tryPromise({ try: () => dirSize(task.path), catch: () => projectGitError("failed") });

  return {
    inspect,
    init,
    hasBranch,
    openTask,
    status,
    commits,
    diff,
    land,
    closeTask,
    size,
    commitTask,
    commitPersonEdit,
    listFiles,
    mergeMain,
    testTask,
  };
}

export type ProjectGit = ReturnType<typeof projectGit>;
