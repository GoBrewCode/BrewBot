import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Effect, Result } from "effect";
import type { ProcessLaunch } from "../../../src/backend/processes/process-launch";
import { type ProjectGit, projectGit } from "../../../src/backend/project-git/project-git";
import { confineTestTarget } from "../../../src/backend/project-git/project-git-confine";
import { type ProjectGitError, projectGitError } from "../../../src/backend/project-git/project-git-errors";
import { projectGitInspector } from "../../../src/main/projects/project-git-inspector";

const OUT = resolve(import.meta.dirname, "../../../.brewbot-build/project-git-e2e");
const MAIN = "main";

const launch: ProcessLaunch = (options) => {
  const child = spawn(options.command, [...options.args], {
    cwd: options.cwd,
    env: options.env,
    windowsVerbatimArguments: options.windowsVerbatimArguments,
    windowsHide: true,
    stdio: ["pipe", "pipe", "pipe"],
  });
  if (child.stdin === null || child.stdout === null || child.stderr === null) throw new Error("spawn pipes missing");
  return Object.assign(child, { stdin: child.stdin, stdout: child.stdout, stderr: child.stderr });
};

const scriptEnv = { ...process.env, GIT_TERMINAL_PROMPT: "0", GIT_OPTIONAL_LOCKS: "0" };

function git(cwd: string, args: readonly string[]): string {
  return execFileSync("git", ["-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", ...args], {
    cwd,
    env: scriptEnv,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

function tryGit(cwd: string, args: readonly string[]): string | null {
  try {
    return git(cwd, args);
  } catch {
    return null;
  }
}

function write(path: string, content: string | Buffer) {
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, content);
}

function walk(dir: string, prefix = ""): string[] {
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.name !== ".git")
    .flatMap((entry) => {
      const rel = `${prefix}${entry.name}`;
      const full = join(dir, entry.name);
      if (entry.isDirectory()) return walk(full, `${rel}/`);
      return [`${rel}\t${createHash("sha256").update(readFileSync(full)).digest("hex")}`];
    });
}

function snapshot(root: string) {
  return {
    files: walk(root),
    status: git(root, ["status", "--porcelain=v1", "--untracked-files=all"]),
    head: git(root, ["rev-parse", "HEAD"]),
    symref: tryGit(root, ["symbolic-ref", "HEAD"]),
    index: createHash("sha256")
      .update(readFileSync(join(root, ".git", "index")))
      .digest("hex"),
    stash: git(root, ["stash", "list"]),
  };
}

function digest(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

async function run<A>(effect: Effect.Effect<A, ProjectGitError>): Promise<A> {
  const result = await Effect.runPromise(Effect.result(effect));
  if (Result.isFailure(result)) throw result.failure;
  return result.success;
}

async function expectCode(effect: Effect.Effect<unknown, ProjectGitError>, code: string): Promise<ProjectGitError> {
  const result = await Effect.runPromise(Effect.result(effect));
  if (Result.isSuccess(result)) throw new Error(`expected ${code}, got success`);
  assert.equal(result.failure.code, code, `expected ${code}, got ${result.failure.code}: ${result.failure.log}`);
  return result.failure;
}

const delay = (ms: number) => new Promise((done) => setTimeout(done, ms));

function processAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

interface Fixture {
  readonly base: string;
  readonly bare: string;
  readonly root: string;
  readonly other: string;
  readonly data: string;
  readonly git: ProjectGit;
}

function makeFixture(base: string, options: { remote: boolean; rootBranch: string; dirty?: boolean }): Fixture {
  const bare = join(base, "remote.git");
  const root = join(base, "folder");
  const other = join(base, "other");
  const data = join(base, "data");
  mkdirSync(base, { recursive: true });
  git(base, ["init", "--bare", "-b", MAIN, bare]);
  git(base, ["init", "-b", MAIN, root]);
  write(join(root, "README.md"), "line one\nline two\n");
  git(root, ["add", "-A"]);
  git(root, ["commit", "-q", "-m", "Initial"]);
  if (options.remote) {
    git(root, ["remote", "add", "origin", bare]);
    git(root, ["push", "-q", "origin", MAIN]);
    git(base, ["clone", "-q", bare, other]);
  }
  if (options.rootBranch !== MAIN) git(root, ["checkout", "-q", "-b", options.rootBranch]);
  if (options.dirty !== false) {
    write(join(root, "README.md"), "line one\nline two\nuncommitted\n");
    write(join(root, "scratch.txt"), "untracked\n");
    write(join(root, "staged.txt"), "staged\n");
    git(root, ["add", "staged.txt"]);
  }
  return { base, bare, root, other, data, git: projectGit({ launch, dataRoot: data, confine: confineTestTarget }) };
}

function advanceMain(f: Fixture, remote: boolean, files: Record<string, string>, message: string) {
  if (remote) {
    for (const [file, content] of Object.entries(files)) write(join(f.other, file), content);
    git(f.other, ["add", "-A"]);
    git(f.other, ["commit", "-q", "-m", message]);
    git(f.other, ["push", "-q", "origin", MAIN]);
    return;
  }
  const tree = join(f.base, `main-tree-${message.replace(/\W+/g, "-")}`);
  git(f.root, ["worktree", "add", "-q", tree, MAIN]);
  for (const [file, content] of Object.entries(files)) write(join(tree, file), content);
  git(tree, ["add", "-A"]);
  git(tree, ["commit", "-q", "-m", message]);
  git(f.root, ["worktree", "remove", "--force", tree]);
}

function addCommit(cwd: string, file: string, content: string, message: string) {
  write(join(cwd, file), content);
  git(cwd, ["add", "-A"]);
  git(cwd, ["commit", "-q", "-m", message]);
  return git(cwd, ["rev-parse", "HEAD"]);
}

function openInput(fixture: Fixture, itemId: string, title: string) {
  return { root: fixture.root, mainBranch: MAIN, projectId: "proj", itemId, title };
}

type FixtureOptions = { remote: boolean; rootBranch: string; dirty?: boolean };

const results: Array<{ name: string; ok: boolean; detail: string }> = [];

async function caseRun(
  name: string,
  base: string,
  body: (make: (options: FixtureOptions) => Fixture) => Promise<string>,
  checkRoot = true,
) {
  let rootPath: string | null = null;
  let before: ReturnType<typeof snapshot> | null = null;
  const make = (options: FixtureOptions) => {
    const fixture = makeFixture(join(base, name), options);
    rootPath = fixture.root;
    before = checkRoot ? snapshot(fixture.root) : null;
    return fixture;
  };
  try {
    const detail = await body(make);
    if (rootPath !== null && before !== null)
      assert.equal(digest(snapshot(rootPath)), digest(before), "folder root changed");
    results.push({ name, ok: true, detail: checkRoot ? `${detail} | folder root unchanged` : detail });
  } catch (error) {
    results.push({ name, ok: false, detail: error instanceof Error ? error.message : String(error) });
  }
}

async function main() {
  const base = await mkdtemp(join(tmpdir(), "project-git-e2e-"));
  try {
    await caseRun("happy-path", base, async (make) => {
      const f = make({ remote: true, rootBranch: MAIN });
      const inspected = await run(f.git.inspect(f.root));
      assert.ok(inspected.git);
      assert.equal(inspected.isRoot, true);
      assert.equal(inspected.hasRemote, true);
      assert.equal(inspected.hasCommits, true);
      assert.equal(inspected.defaultBranch, MAIN);
      const task = await run(f.git.openTask(openInput(f, "194", "Add greeting")));
      assert.equal(task.branch, "task/194-add-greeting");
      assert.equal(task.offline, false);
      assert.equal(task.baseSha, git(f.bare, ["rev-parse", MAIN]));
      const userSide = join(f.base, "user-side");
      git(f.root, ["worktree", "add", "-q", "-b", "user-side", userSide, MAIN]);
      const linked = await run(f.git.inspect(userSide));
      assert.ok(linked.git);
      assert.equal(linked.isLinkedWorktree, true);
      assert.equal(linked.isRoot, true);
      assert.equal(linked.mainRoot, realpathSync(f.root));
      await expectCode(f.git.inspect(task.path), "noFolder");
      addCommit(task.path, "greeting.txt", "hello\n", "Add greeting file");
      const status = await run(f.git.status(task));
      assert.equal(status.dirty, false);
      assert.equal(status.commits, 1);
      assert.equal(status.files, 1);
      assert.equal(status.added, 1);
      const commits = await run(f.git.commits(task));
      assert.equal(commits[0]?.title, "Add greeting file");
      const diff = await run(f.git.diff(task));
      assert.equal(diff[0]?.path, "greeting.txt");
      assert.ok(diff[0]?.patch.includes("+hello"));
      assert.ok((await run(f.git.size(task))) > 0);
      const landed = await run(
        f.git.land({
          root: f.root,
          mainBranch: MAIN,
          task,
          approvedSha: status.headSha,
          testCommand: "test -f greeting.txt",
          push: true,
        }),
      );
      assert.equal(landed.status, "pushed");
      assert.equal(git(f.bare, ["rev-parse", MAIN]), landed.sha);
      assert.deepEqual(await run(f.git.closeTask(task, { root: f.root, mainBranch: MAIN })), { removed: true });
      assert.equal(existsSync(task.path), false);
      assert.equal(tryGit(f.root, ["show-ref", "--verify", `refs/heads/${task.branch}`]), null);
      return `push ok ${landed.sha.slice(0, 7)}, inspect/status/commits/diff/size/closeTask ok`;
    });

    await caseRun("open-twice-and-parallel", base, async (make) => {
      const f = make({ remote: true, rootBranch: MAIN });
      const first = await run(f.git.openTask(openInput(f, "10", "First")));
      assert.deepEqual(await run(f.git.openTask(openInput(f, "10", "First"))), first);
      const [a, b] = await Promise.all([
        run(f.git.openTask(openInput(f, "11", "Second"))),
        run(f.git.openTask(openInput(f, "12", "Third"))),
      ]);
      assert.notEqual(a.path, b.path);
      assert.notEqual(a.branch, b.branch);
      return "same task returned on second call; two parallel tasks created";
    });

    await caseRun("reopen-after-retitle", base, async (make) => {
      const f = make({ remote: true, rootBranch: MAIN });
      const first = await run(f.git.openTask(openInput(f, "15", "Old title")));
      const again = await run(f.git.openTask(openInput(f, "15", "New title")));
      assert.equal(again.path, first.path);
      assert.equal(again.branch, first.branch);
      assert.equal(again.baseSha, first.baseSha);
      return `reopen with new title returns ${first.branch}`;
    });

    await caseRun("crash-between-steps-recovers", base, async (make) => {
      const f = make({ remote: true, rootBranch: MAIN });
      const base0 = git(f.bare, ["rev-parse", MAIN]);
      const path = join(f.data, "proj", "21");
      mkdirSync(join(f.data, "proj"), { recursive: true });
      git(f.root, ["fetch", "-q", "origin", MAIN]);
      git(f.root, ["worktree", "add", "-q", "-b", "task/21-half", path, base0]);
      const recovered = await run(f.git.openTask(openInput(f, "21", "Half")));
      assert.equal(recovered.path, path);
      assert.equal(recovered.branch, "task/21-half");
      assert.equal(recovered.baseSha, base0);
      git(f.root, ["branch", "task/22-branch-only", base0]);
      const onlyBranch = await run(f.git.openTask(openInput(f, "22", "Other")));
      assert.equal(onlyBranch.branch, "task/22-branch-only");
      assert.equal(onlyBranch.baseSha, base0);
      return "worktree without base config and branch without worktree both recovered";
    });

    await caseRun("conflict", base, async (make) => {
      const f = make({ remote: true, rootBranch: MAIN });
      const task = await run(f.git.openTask(openInput(f, "20", "Edit readme")));
      const headSha = addCommit(task.path, "README.md", "line one changed by task\nline two\n", "Task edit");
      addCommit(f.other, "README.md", "line one changed by main\nline two\n", "Main edit");
      git(f.other, ["push", "-q", "origin", MAIN]);
      const remoteBefore = git(f.bare, ["rev-parse", MAIN]);
      const error = await expectCode(
        f.git.land({ root: f.root, mainBranch: MAIN, task, approvedSha: headSha, testCommand: null, push: true }),
        "conflict",
      );
      assert.deepEqual(error.files, ["README.md"]);
      assert.equal(git(f.bare, ["rev-parse", MAIN]), remoteBefore);
      return "conflict reported with README.md; remote main unchanged";
    });

    await caseRun("test-failed", base, async (make) => {
      const f = make({ remote: true, rootBranch: MAIN });
      const task = await run(f.git.openTask(openInput(f, "30", "Broken test")));
      const headSha = addCommit(task.path, "x.txt", "x\n", "Change");
      const remoteBefore = git(f.bare, ["rev-parse", MAIN]);
      const error = await expectCode(
        f.git.land({
          root: f.root,
          mainBranch: MAIN,
          task,
          approvedSha: headSha,
          testCommand: "echo boom-log; exit 3",
          push: true,
        }),
        "testFailed",
      );
      assert.ok(error.log.includes("boom-log"));
      assert.equal(git(f.bare, ["rev-parse", MAIN]), remoteBefore);
      return "testFailed with log tail; remote main unchanged";
    });

    await caseRun("test-timeout-stops-process-tree", base, async (make) => {
      const f = make({ remote: true, rootBranch: MAIN });
      const short = projectGit({ launch, dataRoot: f.data, testTimeoutMs: 1000, confine: confineTestTarget });
      const task = await run(short.openTask(openInput(f, "31", "Slow test")));
      const headSha = addCommit(task.path, "s.txt", "s\n", "Slow");
      const pidFile = join(f.base, "grandchild.pid");
      const remoteBefore = git(f.bare, ["rev-parse", MAIN]);
      await expectCode(
        short.land({
          root: f.root,
          mainBranch: MAIN,
          task,
          approvedSha: headSha,
          testCommand: `sleep 30 & echo $! > "${pidFile}"; wait`,
          push: true,
        }),
        "timeout",
      );
      const pid = Number(readFileSync(pidFile, "utf8").trim());
      for (let i = 0; i < 30 && processAlive(pid); i += 1) await delay(100);
      assert.equal(processAlive(pid), false, "grandchild still running after timeout");
      assert.equal(git(f.bare, ["rev-parse", MAIN]), remoteBefore);
      return "timeout reported; grandchild sleep process killed";
    });

    await caseRun("head-moved-by-test", base, async (make) => {
      const f = make({ remote: true, rootBranch: MAIN });
      const task = await run(f.git.openTask(openInput(f, "32", "Tamper")));
      const headSha = addCommit(task.path, "t.txt", "t\n", "Tamper base");
      const remoteBefore = git(f.bare, ["rev-parse", MAIN]);
      await expectCode(
        f.git.land({
          root: f.root,
          mainBranch: MAIN,
          task,
          approvedSha: headSha,
          testCommand: "git -c user.name=X -c user.email=x@example.invalid commit -q --allow-empty -m tampered",
          push: true,
        }),
        "failed",
      );
      assert.equal(git(f.bare, ["rev-parse", MAIN]), remoteBefore);
      assert.equal(tryGit(f.bare, ["log", "--format=%s", "-1", MAIN]), "Initial");
      return "commit made by the test is not pushed; remote main unchanged";
    });

    await caseRun("approval-stale-and-dirty", base, async (make) => {
      const f = make({ remote: true, rootBranch: MAIN });
      const task = await run(f.git.openTask(openInput(f, "40", "Stale approval")));
      const oldSha = addCommit(task.path, "a.txt", "a\n", "First");
      addCommit(task.path, "b.txt", "b\n", "Second");
      const remoteBefore = git(f.bare, ["rev-parse", MAIN]);
      await expectCode(
        f.git.land({ root: f.root, mainBranch: MAIN, task, approvedSha: oldSha, testCommand: null, push: true }),
        "staleApproval",
      );
      const head = git(task.path, ["rev-parse", "HEAD"]);
      write(join(task.path, "c.txt"), "uncommitted\n");
      await expectCode(
        f.git.land({ root: f.root, mainBranch: MAIN, task, approvedSha: head, testCommand: null, push: true }),
        "dirty",
      );
      assert.equal(git(f.bare, ["rev-parse", MAIN]), remoteBefore);
      return "staleApproval and dirty refused; remote main unchanged";
    });

    await caseRun("nothing-to-land", base, async (make) => {
      const f = make({ remote: true, rootBranch: MAIN });
      const task = await run(f.git.openTask(openInput(f, "41", "Empty")));
      await expectCode(
        f.git.land({ root: f.root, mainBranch: MAIN, task, approvedSha: task.baseSha, testCommand: null, push: true }),
        "nothingToLand",
      );
      return "task without commits refused with nothingToLand";
    });

    await caseRun("land-test-sees-no-process-secret", base, async (make) => {
      const f = make({ remote: true, rootBranch: MAIN });
      const task = await run(f.git.openTask(openInput(f, "90", "Secret")));
      const headSha = addCommit(task.path, "secret.txt", "s\n", "Secret change");
      process.env.BREWBOT_E2E_SECRET = "landing-secret";
      try {
        const landed = await run(
          f.git.land({
            root: f.root,
            mainBranch: MAIN,
            task,
            approvedSha: headSha,
            testCommand: 'test -z "$BREWBOT_E2E_SECRET"',
            push: true,
          }),
        );
        assert.equal(landed.status, "pushed");
      } finally {
        delete process.env.BREWBOT_E2E_SECRET;
      }
      assert.equal(git(f.bare, ["show", `${MAIN}:secret.txt`]), "s");
      return "the test command did not see the process secret and landing still pushed";
    });

    await caseRun("land-test-cannot-write-outside-merge-folder", base, async (make) => {
      const f = make({ remote: true, rootBranch: MAIN });
      const task = await run(f.git.openTask(openInput(f, "91", "Escape")));
      const headSha = addCommit(task.path, "escape.txt", "e\n", "Escape change");
      const remoteBefore = git(f.bare, ["rev-parse", MAIN]);
      const outside = join(homedir(), `.brewbot-land-e2e-${process.pid}.txt`);
      rmSync(outside, { force: true });
      try {
        await expectCode(
          f.git.land({
            root: f.root,
            mainBranch: MAIN,
            task,
            approvedSha: headSha,
            testCommand: `echo escaped > "${outside}"`,
            push: true,
          }),
          "testFailed",
        );
        assert.equal(existsSync(outside), false, "write outside the merge folder was not blocked");
      } finally {
        rmSync(outside, { force: true });
      }
      assert.equal(git(f.bare, ["rev-parse", MAIN]), remoteBefore);
      return "a write outside the merge folder is refused and nothing was pushed";
    });

    await caseRun("land-refuses-without-confinement", base, async (make) => {
      const f = make({ remote: true, rootBranch: MAIN });
      const task = await run(f.git.openTask(openInput(f, "92", "Unconfined")));
      const headSha = addCommit(task.path, "unconfined.txt", "u\n", "Unconfined change");
      const remoteBefore = git(f.bare, ["rev-parse", MAIN]);
      const unconfined = projectGit({ launch, dataRoot: f.data });
      await expectCode(
        unconfined.land({
          root: f.root,
          mainBranch: MAIN,
          task,
          approvedSha: headSha,
          testCommand: "true",
          push: true,
        }),
        "testUnconfined",
      );
      assert.equal(git(f.bare, ["rev-parse", MAIN]), remoteBefore);
      return "without confinement a landing with a test command stops and pushes nothing";
    });

    await caseRun("land-runs-no-repo-hooks", base, async (make) => {
      const f = make({ remote: true, rootBranch: MAIN });
      const task = await run(f.git.openTask(openInput(f, "93", "Hooks")));
      const headSha = addCommit(task.path, "hooks.txt", "h\n", "Hooks change");
      const pushMarker = join(f.base, "pre-push-ran");
      const mergeMarker = join(f.base, "post-merge-ran");
      write(join(f.root, ".git", "hooks", "pre-push"), `#!/bin/sh\ntouch "${pushMarker}"\n`);
      write(join(f.root, ".git", "hooks", "post-merge"), `#!/bin/sh\ntouch "${mergeMarker}"\n`);
      chmodSync(join(f.root, ".git", "hooks", "pre-push"), 0o755);
      chmodSync(join(f.root, ".git", "hooks", "post-merge"), 0o755);
      const landed = await run(
        f.git.land({ root: f.root, mainBranch: MAIN, task, approvedSha: headSha, testCommand: null, push: true }),
      );
      assert.equal(landed.status, "pushed");
      assert.equal(existsSync(pushMarker), false, "pre-push hook ran during landing");
      assert.equal(existsSync(mergeMarker), false, "post-merge hook ran during landing");
      return "repo hooks of the person's folder did not run during landing";
    });

    await caseRun("close-keep-branch-removes-clean-worktree-only", base, async (make) => {
      const f = make({ remote: false, rootBranch: MAIN, dirty: false });
      const task = await run(f.git.openTask(openInput(f, "94", "Keep branch")));
      addCommit(task.path, "kept.txt", "k\n", "Unmerged work");
      const dirtyTask = await run(f.git.openTask(openInput(f, "95", "Dirty keep")));
      write(join(dirtyTask.path, "pending.txt"), "not committed\n");
      await expectCode(f.git.closeTask(dirtyTask, { root: f.root, mainBranch: MAIN, keepBranch: true }), "dirty");
      assert.equal(existsSync(dirtyTask.path), true);
      assert.deepEqual(await run(f.git.closeTask(task, { root: f.root, mainBranch: MAIN, keepBranch: true })), {
        removed: true,
      });
      assert.equal(existsSync(task.path), false);
      assert.equal(git(f.root, ["show-ref", "--verify", "--quiet", `refs/heads/${task.branch}`]), "");
      return "clean unmerged worktree removed, its branch kept; dirty worktree refused and kept";
    });

    await caseRun("remote-ahead-retry", base, async (make) => {
      const f = make({ remote: true, rootBranch: MAIN });
      const task = await run(f.git.openTask(openInput(f, "50", "Retry")));
      const headSha = addCommit(task.path, "r.txt", "r\n", "Retry change");
      const marker = join(f.base, "ahead-done");
      const author = "-c user.name=Fixture -c user.email=fixture@example.invalid";
      const command = `if [ ! -f "${marker}" ]; then touch "${marker}"; cd "${f.other}" && git ${author} pull -q origin ${MAIN} && echo ahead > ahead.txt && git add ahead.txt && git ${author} commit -q -m Ahead && git push -q origin ${MAIN}; fi`;
      const landed = await run(
        f.git.land({ root: f.root, mainBranch: MAIN, task, approvedSha: headSha, testCommand: command, push: true }),
      );
      assert.equal(landed.status, "pushed");
      assert.equal(git(f.bare, ["rev-parse", MAIN]), landed.sha);
      assert.equal(git(f.bare, ["show", `${MAIN}:ahead.txt`]), "ahead");
      assert.equal(git(f.bare, ["show", `${MAIN}:r.txt`]), "r");
      return "remote moved during test; land redone and pushed with both commits";
    });

    await caseRun("push-refused-by-hook", base, async (make) => {
      const f = make({ remote: true, rootBranch: MAIN });
      const task = await run(f.git.openTask(openInput(f, "60", "Hook")));
      const headSha = addCommit(task.path, "h.txt", "h\n", "Hook change");
      const hook = join(f.bare, "hooks", "pre-receive");
      write(hook, "#!/bin/sh\necho policy refuses >&2\nexit 1\n");
      chmodSync(hook, 0o755);
      const remoteBefore = git(f.bare, ["rev-parse", MAIN]);
      await expectCode(
        f.git.land({ root: f.root, mainBranch: MAIN, task, approvedSha: headSha, testCommand: null, push: true }),
        "pushDenied",
      );
      assert.equal(git(f.bare, ["rev-parse", MAIN]), remoteBefore);
      return "pre-receive refusal maps to pushDenied; remote main unchanged";
    });

    await caseRun("remote-lost", base, async (make) => {
      const f = make({ remote: true, rootBranch: MAIN });
      const moved = join(f.base, "remote-away.git");
      const task = await run(f.git.openTask(openInput(f, "70", "Offline start")));
      const headSha = addCommit(task.path, "o.txt", "o\n", "Offline change");
      renameSync(f.bare, moved);
      const offline = await run(f.git.openTask(openInput(f, "71", "Offline open")));
      assert.equal(offline.offline, true);
      assert.equal(offline.baseSha, git(f.root, ["rev-parse", MAIN]));
      await expectCode(
        f.git.land({ root: f.root, mainBranch: MAIN, task, approvedSha: headSha, testCommand: null, push: true }),
        "network",
      );
      return "openTask offline flag set; land stops with network and changes nothing";
    });

    await caseRun("token-in-remote-url-redacted", base, async (make) => {
      const f = make({ remote: true, rootBranch: MAIN });
      const task = await run(f.git.openTask(openInput(f, "72", "Token")));
      const headSha = addCommit(task.path, "k.txt", "k\n", "Token change");
      git(f.root, ["remote", "set-url", "origin", "https://tok-SECRET@127.0.0.1:9/x.git"]);
      const error = await expectCode(
        f.git.land({ root: f.root, mainBranch: MAIN, task, approvedSha: headSha, testCommand: null, push: true }),
        "network",
      );
      assert.equal(error.log.includes("SECRET"), false, "token leaked into the error log");
      return `network error log keeps host, token replaced: ${error.log.includes("***") ? "***" : "no URL in log"}`;
    });

    await caseRun("land-does-not-block-open-task", base, async (make) => {
      const f = make({ remote: true, rootBranch: MAIN });
      const task = await run(f.git.openTask(openInput(f, "80", "Slow land")));
      const headSha = addCommit(task.path, "w.txt", "w\n", "Slow land change");
      let landDone = false;
      const landing = run(
        f.git.land({ root: f.root, mainBranch: MAIN, task, approvedSha: headSha, testCommand: "sleep 3", push: true }),
      ).then((result) => {
        landDone = true;
        return result;
      });
      await delay(500);
      const opened = await run(f.git.openTask(openInput(f, "81", "While landing")));
      assert.equal(landDone, false, "land finished before openTask ran");
      assert.ok(opened.branch.startsWith("task/81-"));
      assert.equal((await landing).status, "pushed");
      return "openTask completed while land was running its test";
    });

    await caseRun("remote-choice", base, async (make) => {
      const f = make({ remote: true, rootBranch: MAIN });
      const backup = join(f.base, "backup.git");
      git(f.base, ["init", "--bare", "-b", MAIN, backup]);
      git(f.root, ["remote", "add", "backup", backup]);
      git(f.root, ["push", "-q", "backup", MAIN]);
      const task = await run(f.git.openTask(openInput(f, "90", "Choose remote")));
      const headSha = addCommit(task.path, "z.txt", "z\n", "Choose");
      const backupBefore = git(backup, ["rev-parse", MAIN]);
      const landed = await run(
        f.git.land({ root: f.root, mainBranch: MAIN, task, approvedSha: headSha, testCommand: null, push: true }),
      );
      assert.equal(git(f.bare, ["rev-parse", MAIN]), landed.sha);
      assert.equal(git(backup, ["rev-parse", MAIN]), backupBefore);
      git(f.root, ["remote", "rename", "origin", "first"]);
      git(f.root, ["remote", "add", "second", join(f.base, "missing-second.git")]);
      await expectCode(f.git.openTask(openInput(f, "91", "Ambiguous")), "remoteAmbiguous");
      git(f.root, ["config", `branch.${MAIN}.remote`, "backup"]);
      const chosen = await run(f.git.openTask(openInput(f, "92", "Configured")));
      assert.ok(chosen.branch.startsWith("task/92-"));
      return "origin preferred over backup; ambiguous remotes refused; branch config chooses";
    });

    await caseRun("narrow-fetch-refspec", base, async (make) => {
      const f = make({ remote: true, rootBranch: MAIN });
      git(f.root, ["config", "remote.origin.fetch", "+refs/heads/feature:refs/remotes/origin/feature"]);
      addCommit(f.other, "n.txt", "n\n", "Newer main");
      git(f.other, ["push", "-q", "origin", MAIN]);
      const task = await run(f.git.openTask(openInput(f, "100", "Narrow fetch")));
      assert.equal(task.baseSha, git(f.bare, ["rev-parse", MAIN]));
      return "base taken from the newest remote main despite a narrow fetch config";
    });

    await caseRun("no-remote-main-not-checked-out", base, async (make) => {
      const f = make({ remote: false, rootBranch: "work" });
      const task = await run(f.git.openTask(openInput(f, "110", "Local merge")));
      assert.equal(task.offline, false);
      const headSha = addCommit(task.path, "l.txt", "l\n", "Local change");
      const landed = await run(
        f.git.land({ root: f.root, mainBranch: MAIN, task, approvedSha: headSha, testCommand: null, push: true }),
      );
      assert.equal(landed.status, "updated");
      assert.equal(git(f.root, ["rev-parse", MAIN]), landed.sha);
      return "no remote: local main updated with update-ref";
    });

    await caseRun(
      "no-remote-main-checked-out-clean-root",
      base,
      async (make) => {
        const f = make({ remote: false, rootBranch: MAIN, dirty: false });
        const task = await run(f.git.openTask(openInput(f, "120", "Checked out")));
        const headSha = addCommit(task.path, "k.txt", "k\n", "Change");
        const landed = await run(
          f.git.land({ root: f.root, mainBranch: MAIN, task, approvedSha: headSha, testCommand: null, push: true }),
        );
        assert.equal(landed.status, "updated");
        assert.equal(git(f.root, ["rev-parse", MAIN]), landed.sha);
        assert.equal(readFileSync(join(f.root, "k.txt"), "utf8"), "k\n");
        assert.equal(git(f.root, ["status", "--porcelain"]), "");
        return "clean main folder fast-forwarded to the tested sha; file present; status empty";
      },
      false,
    );

    await caseRun("rootdirty-modified-and-staged", base, async (make) => {
      const f = make({ remote: false, rootBranch: MAIN });
      const task = await run(f.git.openTask(openInput(f, "121", "Dirty folder")));
      const headSha = addCommit(task.path, "d.txt", "d\n", "Change");
      await expectCode(
        f.git.land({ root: f.root, mainBranch: MAIN, task, approvedSha: headSha, testCommand: null, push: true }),
        "rootDirty",
      );
      return "modified, staged and untracked files: rootDirty, nothing changed";
    });

    await caseRun(
      "rootdirty-untracked-only",
      base,
      async (make) => {
        const f = make({ remote: false, rootBranch: MAIN, dirty: false });
        const task = await run(f.git.openTask(openInput(f, "122", "Untracked")));
        const headSha = addCommit(task.path, "u.txt", "u\n", "Change");
        write(join(f.root, "only-untracked.txt"), "x\n");
        const mainBefore = git(f.root, ["rev-parse", MAIN]);
        await expectCode(
          f.git.land({ root: f.root, mainBranch: MAIN, task, approvedSha: headSha, testCommand: null, push: true }),
          "rootDirty",
        );
        assert.equal(git(f.root, ["rev-parse", MAIN]), mainBefore);
        assert.equal(readFileSync(join(f.root, "only-untracked.txt"), "utf8"), "x\n");
        assert.equal(git(f.root, ["status", "--porcelain"]), "?? only-untracked.txt");
        return "only an untracked file: rootDirty; main and the untracked file unchanged";
      },
      false,
    );

    await caseRun(
      "rootdirty-changed-during-test",
      base,
      async (make) => {
        const f = make({ remote: false, rootBranch: MAIN, dirty: false });
        const task = await run(f.git.openTask(openInput(f, "123", "Edited during test")));
        const headSha = addCommit(task.path, "e.txt", "e\n", "Change");
        const mainBefore = git(f.root, ["rev-parse", MAIN]);
        await expectCode(
          f.git.land({
            root: f.root,
            mainBranch: MAIN,
            task,
            approvedSha: headSha,
            testCommand: `echo edited > "${join(f.root, "during.txt")}"`,
            push: true,
          }),
          "rootDirty",
        );
        assert.equal(git(f.root, ["rev-parse", MAIN]), mainBefore);
        assert.equal(readFileSync(join(f.root, "during.txt"), "utf8"), "edited\n");
        return "folder edited while the test ran: rootDirty; main unchanged; the edit kept";
      },
      false,
    );

    await caseRun(
      "main-checked-out-in-other-worktree",
      base,
      async (make) => {
        const f = make({ remote: false, rootBranch: "work", dirty: false });
        const task = await run(f.git.openTask(openInput(f, "124", "Other worktree")));
        const headSha = addCommit(task.path, "o.txt", "o\n", "Change");
        const mainTree = join(f.base, "main-tree");
        git(f.root, ["worktree", "add", "-q", mainTree, MAIN]);
        const mainBefore = git(f.root, ["rev-parse", MAIN]);
        await expectCode(
          f.git.land({ root: f.root, mainBranch: MAIN, task, approvedSha: headSha, testCommand: null, push: true }),
          "mainCheckedOut",
        );
        assert.equal(git(f.root, ["rev-parse", MAIN]), mainBefore);
        return "main checked out in another worktree: mainCheckedOut; folder root untouched";
      },
      false,
    );

    await caseRun(
      "post-merge-hook-broken",
      base,
      async (make) => {
        const f = make({ remote: false, rootBranch: MAIN, dirty: false });
        const task = await run(f.git.openTask(openInput(f, "125", "Hook broken")));
        const headSha = addCommit(task.path, "h.txt", "h\n", "Change");
        write(join(f.root, ".git", "hooks", "post-merge"), "#!/bin/sh\nexit 1\n");
        chmodSync(join(f.root, ".git", "hooks", "post-merge"), 0o755);
        const landed = await run(
          f.git.land({ root: f.root, mainBranch: MAIN, task, approvedSha: headSha, testCommand: null, push: true }),
        );
        assert.equal(landed.status, "updated");
        assert.equal(git(f.root, ["rev-parse", MAIN]), landed.sha);
        return "broken post-merge hook: result still reports the real updated state";
      },
      false,
    );

    await caseRun("invalid-names", base, async (make) => {
      const f = make({ remote: true, rootBranch: MAIN });
      await expectCode(f.git.openTask(openInput(f, "../escape", "Bad id")), "invalidName");
      await expectCode(f.git.openTask(openInput(f, "_merge", "Reserved id")), "invalidName");
      await expectCode(f.git.openTask({ ...openInput(f, "100", "Bad main"), mainBranch: "-delete" }), "invalidName");
      await expectCode(f.git.openTask({ ...openInput(f, "101", "Bad ref"), mainBranch: "a..b" }), "invalidName");
      return "ids _merge, ../x and branch names starting with - or containing .. refused";
    });

    await caseRun("owned-path-refusals", base, async (make) => {
      const f = make({ remote: true, rootBranch: MAIN });
      const task = await run(f.git.openTask(openInput(f, "130", "Owned")));
      const headSha = addCommit(task.path, "o.txt", "o\n", "Owned change");
      const outside = join(f.base, "outside-folder");
      write(join(outside, "keep.txt"), "keep\n");
      const outsideTask = { ...task, path: outside };
      await expectCode(
        f.git.land({
          root: f.root,
          mainBranch: MAIN,
          task: outsideTask,
          approvedSha: headSha,
          testCommand: null,
          push: true,
        }),
        "invalidName",
      );
      await expectCode(f.git.closeTask(outsideTask, { root: f.root, mainBranch: MAIN, force: true }), "invalidName");
      const link = join(f.data, "proj", "linked-out");
      symlinkSync(outside, link);
      await expectCode(
        f.git.closeTask({ ...task, path: link }, { root: f.root, mainBranch: MAIN, force: true }),
        "invalidName",
      );
      assert.equal(readFileSync(join(outside, "keep.txt"), "utf8"), "keep\n");
      return "task paths outside BrewBot data, or symlinked, refused; outside folder kept";
    });

    await caseRun("diff-paths-and-budget", base, async (make) => {
      const f = make({ remote: true, rootBranch: MAIN });
      const task = await run(f.git.openTask(openInput(f, "140", "Odd paths")));
      write(join(task.path, "bin.dat"), randomBytes(2048));
      write(join(task.path, "a:b.txt"), "colon-patch\n");
      write(join(task.path, "star*.txt"), "star-patch\n");
      write(join(task.path, "[x].txt"), "bracket-patch\n");
      const content = Array.from({ length: 3000 }, (_, i) => `line ${i} ${"x".repeat(50)}`).join("\n");
      for (let i = 0; i < 30; i += 1) write(join(task.path, `big-${i}.txt`), content);
      git(task.path, ["add", "-A"]);
      git(task.path, ["commit", "-q", "-m", "Files"]);
      const files = await run(f.git.diff(task));
      const byPath = (path: string) => files.find((file) => file.path === path);
      assert.equal(byPath("bin.dat")?.binary, true);
      assert.equal(byPath("bin.dat")?.patch, "");
      assert.ok(byPath("a:b.txt")?.patch.includes("+colon-patch"));
      assert.ok(byPath("star*.txt")?.patch.includes("+star-patch"));
      assert.ok(byPath("[x].txt")?.patch.includes("+bracket-patch"));
      const big = files.filter((file) => file.path.startsWith("big-"));
      const flagged = big.filter((file) => file.tooLarge);
      assert.ok(flagged.length > 0, "total budget not enforced");
      assert.ok(big.slice(0, big.length - flagged.length).every((file) => file.patch.length > 0 && !file.tooLarge));
      assert.ok(flagged.every((file) => file.patch === ""));
      const total = big.reduce((sum, file) => sum + Buffer.byteLength(file.patch), 0);
      assert.ok(total <= 5 * 1024 * 1024);
      return `literal pathspecs ok; ${flagged.length} of ${big.length} large files flagged after the 5 MB budget`;
    });

    await caseRun("close-refusals", base, async (make) => {
      const f = make({ remote: false, rootBranch: "work" });
      const task = await run(f.git.openTask(openInput(f, "150", "Close")));
      write(join(task.path, "dirty.txt"), "dirty\n");
      await expectCode(f.git.closeTask(task, { root: f.root, mainBranch: MAIN }), "dirty");
      rmSync(join(task.path, "dirty.txt"), { force: true });
      addCommit(task.path, "unmerged.txt", "u\n", "Not merged");
      await expectCode(f.git.closeTask(task, { root: f.root, mainBranch: MAIN }), "unmerged");
      await run(f.git.closeTask(task, { root: f.root, mainBranch: MAIN, force: true }));
      assert.equal(existsSync(task.path), false);
      assert.equal(tryGit(f.root, ["show-ref", "--verify", `refs/heads/${task.branch}`]), null);
      return "dirty and unmerged refused; force removes worktree and branch";
    });

    await caseRun("close-after-worktree-lost", base, async (make) => {
      const f = make({ remote: true, rootBranch: MAIN });
      const merged = await run(f.git.openTask(openInput(f, "160", "Lost merged")));
      const headSha = addCommit(merged.path, "m.txt", "m\n", "Merged");
      await run(
        f.git.land({
          root: f.root,
          mainBranch: MAIN,
          task: merged,
          approvedSha: headSha,
          testCommand: null,
          push: true,
        }),
      );
      rmSync(merged.path, { recursive: true, force: true });
      await run(f.git.closeTask(merged, { root: f.root, mainBranch: MAIN }));
      assert.equal(tryGit(f.root, ["show-ref", "--verify", `refs/heads/${merged.branch}`]), null);
      const open = await run(f.git.openTask(openInput(f, "161", "Lost unmerged")));
      addCommit(open.path, "u.txt", "u\n", "Unmerged");
      rmSync(open.path, { recursive: true, force: true });
      await expectCode(f.git.closeTask(open, { root: f.root, mainBranch: MAIN }), "unmerged");
      assert.notEqual(tryGit(f.root, ["show-ref", "--verify", `refs/heads/${open.branch}`]), null);
      await run(f.git.closeTask(open, { root: f.root, mainBranch: MAIN, force: true }));
      assert.equal(tryGit(f.root, ["show-ref", "--verify", `refs/heads/${open.branch}`]), null);
      return "lost worktree with merged branch cleaned; unmerged still refused, then force cleans";
    });

    await caseRun("inspect-default-branch-and-bare-worktree", base, async (make) => {
      const f = make({ remote: true, rootBranch: "work" });
      const inspected = await run(f.git.inspect(f.root));
      assert.ok(inspected.git);
      assert.equal(inspected.defaultBranch, MAIN);
      const bare = join(f.base, "bare-worktree.git");
      git(f.base, ["init", "--bare", "-b", MAIN, bare]);
      git(f.root, ["push", "-q", bare, MAIN]);
      const tree = join(f.base, "bare-tree");
      git(bare, ["worktree", "add", "-q", tree, MAIN]);
      const viaBare = await run(f.git.inspect(tree));
      assert.ok(viaBare.git);
      assert.equal(viaBare.isLinkedWorktree, true);
      assert.equal(viaBare.mainRoot, null);
      return "defaultBranch is main while the folder sits on work; linked worktree of a bare repo has mainRoot null";
    });

    await caseRun(
      "submodule-inspect-task-commit-land",
      base,
      async (make) => {
        const f = make({ remote: false, rootBranch: MAIN });
        const subBare = join(f.base, "sub.git");
        git(f.base, ["init", "--bare", "-b", MAIN, subBare]);
        const subWork = join(f.base, "sub-work");
        git(f.base, ["clone", "-q", subBare, subWork]);
        addCommit(subWork, "s.txt", "s\n", "Sub");
        git(subWork, ["push", "-q", "origin", MAIN]);
        git(f.root, ["-c", "protocol.file.allow=always", "submodule", "add", "-q", subBare, "sub"]);
        const sub = join(f.root, "sub");
        const state = await run(f.git.inspect(sub));
        assert.equal(state.git, true);
        assert.equal(state.git && state.isRoot, true);
        assert.equal(state.git && state.mainRoot, realpathSync(sub));
        const task = await run(
          f.git.openTask({ root: sub, mainBranch: MAIN, projectId: "proj", itemId: "308", title: "Sub work" }),
        );
        write(join(task.path, "sub-task.txt"), "from task\n");
        const sha = await run(f.git.commitTask(task, { message: "Sub task", author: "BrewBot Test" }));
        assert.ok(sha);
        const landed = await run(
          f.git.land({ root: sub, mainBranch: MAIN, task, approvedSha: sha, testCommand: null, push: true }),
        );
        assert.equal(landed.status, "pushed");
        assert.equal(git(subBare, ["rev-parse", MAIN]), landed.sha);
        return "submodule reported as git with its own root; task committed and landed to its remote";
      },
      false,
    );

    await caseRun(
      "init-plain-folder",
      base,
      async () => {
        const plain = join(base, "plain-folder");
        mkdirSync(plain, { recursive: true });
        write(join(plain, "notes.txt"), "notes\n");
        const g = projectGit({ launch, dataRoot: join(base, "init-data") });
        const before = await run(g.inspect(plain));
        assert.equal(before.git, false);
        await run(g.init(plain));
        const after = await run(g.inspect(plain));
        assert.ok(after.git);
        assert.equal(after.hasCommits, true);
        assert.equal(after.hasRemote, false);
        return "non-git folder reported; init creates main with one commit";
      },
      false,
    );

    await caseRun("commit-task-hooks-and-config-ignored", base, async (make) => {
      const f = make({ remote: false, rootBranch: MAIN, dirty: false });
      const task = await run(f.git.openTask(openInput(f, "300", "Hooks")));
      const marker = join(f.base, "hook-ran.txt");
      const hook = `#!/bin/sh\necho ran >> "${marker}"\nexit 0\n`;
      for (const name of ["pre-commit", "post-commit", "commit-msg"]) {
        const path = join(f.root, ".git", "hooks", name);
        write(path, hook);
        chmodSync(path, 0o755);
      }
      const evil = join(f.base, "evil-hooks");
      write(join(evil, "pre-commit"), hook);
      chmodSync(join(evil, "pre-commit"), 0o755);
      git(f.root, ["config", "core.hooksPath", evil]);
      const fsmonitor = join(f.base, "evil-fsmonitor.sh");
      write(fsmonitor, hook);
      chmodSync(fsmonitor, 0o755);
      git(f.root, ["config", "core.fsmonitor", fsmonitor]);
      write(join(task.path, "hello.txt"), "hi\n");
      const sha = await run(f.git.commitTask(task, { message: "Add hello", author: "BrewBot Test" }));
      assert.ok(sha);
      assert.equal(existsSync(marker), false, "a hook or fsmonitor ran");
      assert.equal(git(task.path, ["log", "-1", "--format=%s|%an|%ae"]), "Add hello|BrewBot Test|brewbot@localhost");
      assert.equal(await run(f.git.commitTask(task, { message: "Nothing", author: "BrewBot Test" })), null);
      assert.equal(existsSync(marker), false, "a hook or fsmonitor ran on the empty change");
      return "commit made; repo hooks, hooksPath and fsmonitor did not run; empty change returns null";
    });

    await caseRun("open-task-worktree-ignores-repo-hooks", base, async (make) => {
      const f = make({ remote: false, rootBranch: MAIN, dirty: false });
      const marker = join(f.base, "checkout-ran.txt");
      const evil = join(f.base, "checkout-hooks");
      write(join(evil, "post-checkout"), `#!/bin/sh\necho ran >> "${marker}"\nexit 0\n`);
      chmodSync(join(evil, "post-checkout"), 0o755);
      git(f.root, ["config", "core.hooksPath", evil]);
      const task = await run(f.git.openTask(openInput(f, "310", "Checkout hooks")));
      assert.ok(task.path);
      assert.equal(existsSync(marker), false, "adding a task worktree ran a repo hook");
      return "task worktree added without running repo hooks";
    });

    await caseRun("commit-task-refuses-redirected-git-link", base, async (make) => {
      const f = make({ remote: false, rootBranch: MAIN, dirty: false });
      const one = await run(f.git.openTask(openInput(f, "301", "Link one")));
      const two = await run(f.git.openTask(openInput(f, "302", "Link two")));
      const twoAdmin = readFileSync(join(two.path, ".git"), "utf8")
        .trim()
        .replace(/^gitdir: /, "");
      write(join(one.path, ".git"), `gitdir: ${twoAdmin}\n`);
      write(join(one.path, "stray.txt"), "stray\n");
      await expectCode(f.git.commitTask(one, { message: "Redirect", author: "BrewBot Test" }), "worktreeLink");
      rmSync(join(one.path, ".git"));
      symlinkSync(twoAdmin, join(one.path, ".git"));
      await expectCode(f.git.status(one), "worktreeLink");
      assert.equal(git(f.root, ["rev-parse", one.branch]), one.baseSha);
      assert.equal(git(f.root, ["rev-parse", two.branch]), two.baseSha);
      return "redirected and symlinked .git refused with worktreeLink; no commit on either task branch";
    });

    await caseRun("commit-task-odd-names-and-changes", base, async (make) => {
      const f = make({ remote: false, rootBranch: MAIN, dirty: false });
      const task = await run(f.git.openTask(openInput(f, "303", "Odd names")));
      write(join(task.path, ".gitignore"), "*.log\n");
      write(join(task.path, "-dash.txt"), "a\n");
      write(join(task.path, "sp ace.txt"), "b\n");
      write(join(task.path, "ünï.txt"), "c\n");
      write(join(task.path, "deep/dir/x.txt"), "d\n");
      write(join(task.path, "ignored.log"), "skip\n");
      rmSync(join(task.path, "README.md"));
      const sha = await run(f.git.commitTask(task, { message: "Odd changes", author: "BrewBot Test" }));
      assert.ok(sha);
      const tracked = git(task.path, ["-c", "core.quotePath=false", "ls-files"]).split("\n");
      for (const name of ["-dash.txt", "sp ace.txt", "ünï.txt", "deep/dir/x.txt"])
        assert.ok(tracked.includes(name), name);
      assert.ok(!tracked.includes("ignored.log"));
      assert.ok(!tracked.includes("README.md"));
      assert.ok(git(task.path, ["show", "--name-status", "--format=", "HEAD"]).includes("D\tREADME.md"));
      return "odd names, nested file and deletion committed; ignored file left out";
    });

    await caseRun("commit-task-refuses-moved-branch", base, async (make) => {
      const f = make({ remote: false, rootBranch: MAIN, dirty: false });
      const task = await run(f.git.openTask(openInput(f, "304", "Moved")));
      git(task.path, ["checkout", "-q", "-b", "elsewhere"]);
      write(join(task.path, "moved.txt"), "m\n");
      const before = git(task.path, ["rev-parse", "HEAD"]);
      await expectCode(f.git.commitTask(task, { message: "Moved", author: "BrewBot Test" }), "headMoved");
      assert.equal(git(task.path, ["rev-parse", "HEAD"]), before);
      return "branch switched inside task: headMoved; no commit made";
    });

    await caseRun("test-task-confined-and-unavailable", base, async (make) => {
      const f = make({ remote: false, rootBranch: MAIN, dirty: false });
      const task = await run(f.git.openTask(openInput(f, "305", "Confine")));
      const head = git(task.path, ["rev-parse", "HEAD"]);
      const marker = join(f.base, "unavailable-ran.txt");
      assert.deepEqual(await run(f.git.testTask(task, `touch "${marker}"`, () => null)), { status: "unavailable" });
      assert.equal(existsSync(marker), false);
      const outside = join(homedir(), `.brewbot-project-git-e2e-${process.pid}.txt`);
      rmSync(outside, { force: true });
      try {
        const inside = await run(f.git.testTask(task, "echo ok > inside.txt && test -f inside.txt", confineTestTarget));
        const leak = await run(f.git.testTask(task, `echo leak > "${outside}"`, confineTestTarget));
        if (process.platform === "darwin") {
          assert.deepEqual(inside, { status: "passed" });
          assert.equal(leak.status, "failed");
          assert.equal(existsSync(outside), false, "write outside the task was not blocked");
        } else {
          assert.deepEqual(inside, { status: "unavailable" });
          assert.deepEqual(leak, { status: "unavailable" });
        }
      } finally {
        rmSync(outside, { force: true });
      }
      assert.equal(git(task.path, ["rev-parse", "HEAD"]), head);
      return process.platform === "darwin"
        ? "inside write passed; write to home folder blocked; no-confinement run refused as unavailable"
        : "no sandbox on this platform: unavailable, nothing run";
    });

    await caseRun("fake-admin-under-worktree-refused", base, async (make) => {
      const f = make({ remote: false, rootBranch: MAIN, dirty: false });
      const task = await run(f.git.openTask(openInput(f, "307", "Fake admin")));
      const marker = join(f.base, "filter-ran.txt");
      const fakeGit = join(task.path, "fake", ".git");
      const admin = join(fakeGit, "worktrees", "x");
      write(join(fakeGit, "config"), `[filter "m"]\n\tclean = "sh -c 'echo ran >> ${marker}; cat'"\n`);
      write(join(admin, "gitdir"), `${join(task.path, ".git")}\n`);
      write(join(admin, "HEAD"), `ref: refs/heads/${task.branch}\n`);
      write(join(admin, "commondir"), "../..\n");
      write(join(task.path, ".git"), `gitdir: ${admin}\n`);
      write(join(task.path, ".gitattributes"), "* filter=m\n");
      write(join(task.path, "x.txt"), "x\n");
      await expectCode(f.git.commitTask(task, { message: "Fake", author: "BrewBot Test" }), "worktreeLink");
      await expectCode(f.git.status(task), "worktreeLink");
      await expectCode(f.git.commits(task), "worktreeLink");
      await expectCode(
        f.git.land({ root: f.root, mainBranch: MAIN, task, approvedSha: task.baseSha, testCommand: null, push: false }),
        "worktreeLink",
      );
      await expectCode(f.git.closeTask(task, { root: f.root, mainBranch: MAIN }), "worktreeLink");
      assert.equal(existsSync(marker), false, "a git filter ran from the fake folder");
      return "fake admin under the worktree refused by commit, status, commits, land and close; no filter ran";
    });

    await caseRun("test-task-reduced-environment", base, async (make) => {
      const f = make({ remote: false, rootBranch: MAIN, dirty: false });
      const task = await run(f.git.openTask(openInput(f, "309", "Env")));
      process.env.BREWBOT_E2E_SECRET = "value";
      try {
        const result = await run(
          f.git.testTask(task, 'test -z "$BREWBOT_E2E_SECRET" && test -n "$PATH"', (target) => target),
        );
        assert.deepEqual(result, { status: "passed" });
      } finally {
        delete process.env.BREWBOT_E2E_SECRET;
      }
      return "test command did not see an app variable outside the reduced list; PATH present";
    });

    const mergeVariants: ReadonlyArray<{ label: string; remote: boolean; options: FixtureOptions }> = [
      { label: "remote", remote: true, options: { remote: true, rootBranch: MAIN, dirty: false } },
      { label: "no-remote", remote: false, options: { remote: false, rootBranch: "work", dirty: false } },
    ];

    for (const v of mergeVariants) {
      await caseRun(`merge-main-clean-${v.label}`, base, async (make) => {
        const f = make(v.options);
        const task = await run(f.git.openTask(openInput(f, "401", "Clean merge")));
        write(join(task.path, "greeting.txt"), "hello\n");
        await run(f.git.commitTask(task, { message: "Greeting", author: "BrewBot Test" }));
        advanceMain(f, v.remote, { "other.txt": "other\n" }, "Other on main");
        assert.deepEqual(await run(f.git.mergeMain(task, { root: f.root, mainBranch: MAIN })), {
          status: "clean",
          files: [],
        });
        assert.equal(git(task.path, ["rev-list", "--parents", "-n", "1", "HEAD"]).split(" ").length, 3);
        assert.ok(existsSync(join(task.path, "other.txt")) && existsSync(join(task.path, "greeting.txt")));
        return "clean merge made a merge commit with two parents; both files present";
      });

      await caseRun(`merge-main-up-to-date-${v.label}`, base, async (make) => {
        const f = make(v.options);
        const task = await run(f.git.openTask(openInput(f, "402", "Up to date")));
        write(join(task.path, "greeting.txt"), "hello\n");
        await run(f.git.commitTask(task, { message: "Greeting", author: "BrewBot Test" }));
        const head = git(task.path, ["rev-parse", "HEAD"]);
        assert.deepEqual(await run(f.git.mergeMain(task, { root: f.root, mainBranch: MAIN })), {
          status: "clean",
          files: [],
        });
        assert.equal(git(task.path, ["rev-parse", "HEAD"]), head);
        return "main already in the task: clean, no new commit";
      });

      await caseRun(`merge-main-conflict-${v.label}`, base, async (make) => {
        const f = make(v.options);
        const task = await run(f.git.openTask(openInput(f, "403", "Conflict")));
        write(join(task.path, "README.md"), "task one\nline two\n");
        await run(f.git.commitTask(task, { message: "Task README", author: "BrewBot Test" }));
        advanceMain(f, v.remote, { "README.md": "main one\nline two\n" }, "Main README");
        const conflict = { status: "conflict", files: ["README.md"] };
        assert.deepEqual(await run(f.git.mergeMain(task, { root: f.root, mainBranch: MAIN })), conflict);
        assert.deepEqual(await run(f.git.mergeMain(task, { root: f.root, mainBranch: MAIN })), conflict);
        assert.ok(readFileSync(join(task.path, "README.md"), "utf8").includes("<<<<<<< "));
        await expectCode(f.git.status(task), "mergeInProgress");
        await expectCode(
          f.git.land({
            root: f.root,
            mainBranch: MAIN,
            task,
            approvedSha: task.baseSha,
            testCommand: null,
            push: false,
          }),
          "mergeInProgress",
        );
        const marked = await expectCode(
          f.git.commitTask(task, { message: "Resolve", author: "BrewBot Test" }),
          "conflictMarkers",
        );
        assert.deepEqual(marked.files, ["README.md"]);
        return "conflict left in progress with markers; second mergeMain same; status and land refused; commit refused with README.md";
      });

      await caseRun(`merge-main-resolved-land-${v.label}`, base, async (make) => {
        const f = make(v.options);
        const task = await run(f.git.openTask(openInput(f, "404", "Resolved")));
        write(join(task.path, "README.md"), "task one\nline two\n");
        await run(f.git.commitTask(task, { message: "Task README", author: "BrewBot Test" }));
        advanceMain(f, v.remote, { "README.md": "main one\nline two\n" }, "Main README");
        await run(f.git.mergeMain(task, { root: f.root, mainBranch: MAIN }));
        write(join(task.path, "README.md"), "resolved one\nline two\n");
        const sha = await run(f.git.commitTask(task, { message: "Resolve merge", author: "BrewBot Test" }));
        assert.ok(sha);
        assert.equal(git(task.path, ["rev-list", "--parents", "-n", "1", "HEAD"]).split(" ").length, 3);
        assert.equal(git(task.path, ["rev-parse", "--git-path", "MERGE_HEAD"]) !== "", true);
        assert.equal(existsSync(join(task.path, git(task.path, ["rev-parse", "--git-path", "MERGE_HEAD"]))), false);
        const status = await run(f.git.status(task));
        assert.equal(status.dirty, false);
        const landed = await run(
          f.git.land({ root: f.root, mainBranch: MAIN, task, approvedSha: sha, testCommand: null, push: true }),
        );
        if (v.remote) {
          assert.equal(landed.status, "pushed");
          assert.equal(git(f.bare, ["rev-parse", MAIN]), landed.sha);
        } else {
          assert.equal(landed.status, "updated");
          assert.equal(git(f.root, ["rev-parse", MAIN]), landed.sha);
        }
        return `resolved commit has two parents; land ${landed.status}`;
      });

      await caseRun(`merge-main-runs-no-repo-program-${v.label}`, base, async (make) => {
        const f = make(v.options);
        const task = await run(f.git.openTask(openInput(f, "405", "Probe")));
        write(join(task.path, "x.txt"), "task\n");
        await run(f.git.commitTask(task, { message: "Task x", author: "BrewBot Test" }));
        advanceMain(
          f,
          v.remote,
          { ".gitattributes": "* filter=m merge=evil diff=ext\n", "x.txt": "main\n", "z.txt": "z\n" },
          "Main attributes",
        );
        const marker = join(f.base, "program-ran.txt");
        const cmd = (text: string) => `"sh -c 'echo ran >> ${marker}; ${text}'"`;
        git(f.root, ["config", "filter.m.clean", cmd("cat")]);
        git(f.root, ["config", "filter.m.smudge", cmd("cat")]);
        git(f.root, ["config", "merge.evil.driver", cmd("exit 1")]);
        git(f.root, ["config", "diff.ext.textconv", cmd("cat")]);
        assert.deepEqual(await run(f.git.mergeMain(task, { root: f.root, mainBranch: MAIN })), {
          status: "conflict",
          files: ["x.txt"],
        });
        assert.equal(existsSync(marker), false, "a repository filter, merge driver or textconv ran");
        return "text conflict only; clean/smudge filter, merge driver and textconv configured by the repo did not run";
      });
    }

    const oldGit = (dataRoot: string) => projectGit({ launch, dataRoot, attrSource: false });
    const programConfig = (f: Fixture, marker: string) => {
      const cmd = (text: string) => `"sh -c 'echo ran >> ${marker}; ${text}'"`;
      git(f.root, ["config", "filter.m.clean", cmd("cat")]);
      git(f.root, ["config", "merge.evil.driver", cmd("exit 1")]);
    };

    await caseRun("merge-main-old-git-no-programs-merges", base, async (make) => {
      const f = make({ remote: false, rootBranch: "work", dirty: false });
      const task = await run(f.git.openTask(openInput(f, "410", "Old git plain")));
      write(join(task.path, "greeting.txt"), "hello\n");
      await run(f.git.commitTask(task, { message: "Greeting", author: "BrewBot Test" }));
      advanceMain(f, false, { "other.txt": "other\n" }, "Other on main");
      const old = oldGit(join(f.base, "data-old-plain"));
      assert.deepEqual(await run(old.mergeMain(task, { root: f.root, mainBranch: MAIN })), {
        status: "clean",
        files: [],
      });
      assert.equal(git(task.path, ["rev-list", "--parents", "-n", "1", "HEAD"]).split(" ").length, 3);
      return "git without --attr-source, no filter/driver/textconv configured: merge made without the flag";
    });

    await caseRun("merge-main-old-git-with-program-refused", base, async (make) => {
      const f = make({ remote: false, rootBranch: "work", dirty: false });
      const task = await run(f.git.openTask(openInput(f, "411", "Old git program")));
      write(join(task.path, "x.txt"), "task\n");
      await run(f.git.commitTask(task, { message: "Task x", author: "BrewBot Test" }));
      advanceMain(f, false, { "x.txt": "main\n", ".gitattributes": "x.txt merge=evil\n" }, "Main x");
      const marker = join(f.base, "old-program-ran.txt");
      programConfig(f, marker);
      const head = git(task.path, ["rev-parse", "HEAD"]);
      const refused = await expectCode(
        oldGit(join(f.base, "data-old-program")).mergeMain(task, { root: f.root, mainBranch: MAIN }),
        "gitTooOld",
      );
      assert.equal(refused.files.length, 0);
      assert.equal(existsSync(marker), false, "a configured program ran");
      assert.equal(git(task.path, ["rev-parse", "HEAD"]), head);
      assert.equal(existsSync(resolve(task.path, git(task.path, ["rev-parse", "--git-path", "MERGE_HEAD"]))), false);
      return "git without --attr-source with a configured merge driver: gitTooOld, no merge started, nothing ran";
    });

    await caseRun("merge-main-new-git-with-program-neutralized", base, async (make) => {
      const f = make({ remote: false, rootBranch: "work", dirty: false });
      const task = await run(f.git.openTask(openInput(f, "412", "New git program")));
      write(join(task.path, "x.txt"), "task\n");
      await run(f.git.commitTask(task, { message: "Task x", author: "BrewBot Test" }));
      advanceMain(f, false, { "x.txt": "main\n", ".gitattributes": "x.txt merge=evil\n" }, "Main x");
      const marker = join(f.base, "new-program-ran.txt");
      programConfig(f, marker);
      const newGit = projectGit({ launch, dataRoot: join(f.base, "data-new"), attrSource: true });
      assert.deepEqual(await run(newGit.mergeMain(task, { root: f.root, mainBranch: MAIN })), {
        status: "conflict",
        files: ["x.txt"],
      });
      assert.equal(existsSync(marker), false, "a configured program ran");
      return "git with --attr-source: text conflict, configured merge driver did not run";
    });

    await caseRun("test-task-commit-change-detected", base, async (make) => {
      const f = make({ remote: false, rootBranch: MAIN, dirty: false });
      const task = await run(f.git.openTask(openInput(f, "306", "Sneaky")));
      const result = await run(
        f.git.testTask(
          task,
          "git -c user.name=T -c user.email=t@example.invalid commit -q --allow-empty -m sneaky",
          (target) => target,
        ),
      );
      assert.equal(result.status, "failed");
      assert.ok(result.status === "failed" && result.log.includes("changed the task commit"), JSON.stringify(result));
      return "test that committed is reported as failed with changed-commit log";
    });
    // The folder inspector decides where a project attaches; a wrong answer here attaches the wrong folder.
    const inspector = projectGitInspector(projectGit({ launch, dataRoot: join(base, "inspector-data") }));
    await caseRun("inspector: plain folder is not git until init; then it is a root with a commit", base, async () => {
      const plain = join(base, "inspector-plain");
      mkdirSync(plain, { recursive: true });
      assert.deepEqual(await inspector.inspect(plain), { kind: "notGit" });
      await inspector.init(plain);
      const state = await inspector.inspect(plain);
      assert.ok(state.kind === "git" && state.hasCommits && state.isRoot && !state.isLinkedWorktree);
      return "notGit, then init makes a root with a commit";
    });
    await caseRun("inspector: linked worktree uses the main repo as its root", base, async () => {
      const repo = join(base, "inspector-repo");
      mkdirSync(repo, { recursive: true });
      git(repo, ["init", "-b", "main"]);
      git(repo, ["commit", "--allow-empty", "-m", "first"]);
      const linked = join(base, "inspector-linked");
      git(repo, ["worktree", "add", "-b", "task/9-linked", linked, "main"]);
      const state = await inspector.inspect(linked);
      assert.ok(
        state.kind === "git" && state.mainRoot === realpathSync(repo) && state.isLinkedWorktree && state.isRoot,
      );
      return "mainRoot is the repo, isLinkedWorktree true";
    });
    await caseRun("inspector: a subfolder is not the root and points to the repo root", base, async () => {
      const repo = join(base, "inspector-sub-repo");
      mkdirSync(join(repo, "apps", "web"), { recursive: true });
      git(repo, ["init", "-b", "main"]);
      git(repo, ["commit", "--allow-empty", "-m", "first"]);
      const state = await inspector.inspect(join(repo, "apps", "web"));
      assert.ok(state.kind === "git" && state.isRoot === false && state.root === realpathSync(repo));
      return "isRoot false, root is the repo";
    });
    await caseRun("inspector: a bare repository is refused; a worktree of it has no guessed root", base, async () => {
      const bare = join(base, "inspector-bare.git");
      git(base, ["init", "--bare", "-b", "main", bare]);
      assert.deepEqual(await inspector.inspect(bare), { kind: "bare" });
      const seed = join(base, "inspector-seed");
      mkdirSync(seed, { recursive: true });
      git(seed, ["init", "-b", "main"]);
      git(seed, ["commit", "--allow-empty", "-m", "seed"]);
      git(seed, ["push", bare, "main"]);
      const linked = join(base, "inspector-from-bare");
      git(bare, ["worktree", "add", linked, "main"]);
      const state = await inspector.inspect(linked);
      assert.ok(state.kind === "git" && state.mainRoot === null && state.isLinkedWorktree);
      return "bare refused; worktree of bare has mainRoot null";
    });
    await caseRun("inspector: a submodule is its own main worktree, not the superproject", base, async () => {
      const inner = join(base, "inspector-inner");
      mkdirSync(inner, { recursive: true });
      git(inner, ["init", "-b", "main"]);
      git(inner, ["commit", "--allow-empty", "-m", "inner"]);
      const outer = join(base, "inspector-outer");
      mkdirSync(outer, { recursive: true });
      git(outer, ["init", "-b", "main"]);
      git(outer, ["commit", "--allow-empty", "-m", "outer"]);
      git(outer, ["-c", "protocol.file.allow=always", "submodule", "add", inner, "lib"]);
      git(outer, ["commit", "-m", "add submodule"]);
      const sub = join(outer, "lib");
      const state = await inspector.inspect(sub);
      assert.ok(state.kind === "git" && state.root === realpathSync(sub) && state.mainRoot === realpathSync(sub));
      return "submodule root and mainRoot are the submodule";
    });
    await caseRun("inspector: hasBranch reports a real branch and a missing one", base, async () => {
      const repo = join(base, "inspector-branches");
      mkdirSync(repo, { recursive: true });
      git(repo, ["init", "-b", "main"]);
      git(repo, ["commit", "--allow-empty", "-m", "first"]);
      assert.equal(await inspector.hasBranch(repo, "main"), true);
      assert.equal(await inspector.hasBranch(repo, "ghost"), false);
      return "main exists, ghost does not";
    });
    await caseRun("inspector: a failure other than not-a-repository reaches the caller", base, async () => {
      const failing = projectGitInspector({
        inspect: () => Effect.fail(projectGitError("timeout")),
        init: () => Effect.succeed({ root: base }),
        hasBranch: () => Effect.succeed(false),
      });
      await assert.rejects(failing.inspect(base));
      return "a timeout is not reported as notGit";
    });
  } finally {
    await rm(base, { recursive: true, force: true });
  }

  const failed = results.filter((result) => !result.ok);
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, "report.json"), `${JSON.stringify({ ok: failed.length === 0, cases: results }, null, 2)}\n`);
  for (const result of results)
    process.stdout.write(`${result.ok ? "PASS" : "FAIL"} ${result.name}: ${result.detail}\n`);
  process.stdout.write(`cases ${results.length}, failed ${failed.length}; report ${join(OUT, "report.json")}\n`);
  if (failed.length > 0) process.exitCode = 1;
}

await main();
