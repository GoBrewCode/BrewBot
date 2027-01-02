import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { DynamicRecord } from "@brewbot/contracts/runtime-values";
import { Effect, Result } from "effect";
import { migrateBrewBotDatabase } from "../../../src/backend/brewbot-database-schema";
import { databaseRow, optionalStringColumn, requiredStringColumn } from "../../../src/backend/database/database-rows";
import type { ProcessLaunch } from "../../../src/backend/processes/process-launch";
import { projectGit } from "../../../src/backend/project-git/project-git";
import { projectGitError } from "../../../src/backend/project-git/project-git-errors";
import { createProjectApproval, type ProjectBotPort } from "../../../src/backend/projects/project-approval";
import type { ProjectRulesStore } from "../../../src/backend/projects/project-rules";
import type { ProjectRunRow } from "../../../src/backend/projects/project-store";
import { ProjectStore } from "../../../src/backend/projects/project-store";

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

async function settle<A>(effect: Effect.Effect<A, unknown>): Promise<A> {
  const result = await Effect.runPromise(Effect.result(effect));
  if (Result.isFailure(result)) throw result.failure;
  return result.success;
}

const base = realpathSync(mkdtempSync(join(tmpdir(), "project-approval-e2e-")));
const db = new DatabaseSync(join(base, "brewbot.sqlite"));
const store = new ProjectStore(db);
const dataRoot = join(base, "data");
const git_ = projectGit({ launch, dataRoot });
const now = "2027-01-01T00:00:00.000Z";
const resumed: Array<{ itemId: string; reason: string; state: string }> = [];
const rulesAtResume: string[] = [];
const instructions = new Map<string, string>();
const rules: ProjectRulesStore = {
  instructions: (channelId) => instructions.get(channelId) ?? "",
  save: async (channelId, text) => {
    instructions.set(channelId, text);
  },
};
const ticked: string[] = [];
const bot: ProjectBotPort = {
  tick: async (channelId) => {
    ticked.push(channelId);
  },
  resume: async (run, reason) => {
    resumed.push({ itemId: run.itemId, reason, state: run.state });
    rulesAtResume.push(instructions.get(run.channelId) ?? "");
  },
};
const approval = createProjectApproval({
  database: db,
  store,
  git: git_,
  bot,
  rules,
  changed: () => undefined,
  now: () => now,
});
const results: string[] = [];
let nextItem = 1;

migrateBrewBotDatabase(db);

function scenario(name: string, check: () => Promise<void>): Promise<void> {
  return check().then(() => {
    results.push(`ok ${name}`);
  });
}

interface Project {
  channelId: string;
  root: string;
  remote: string | null;
}

function makeProject(name: string, options: { remote: boolean; testCommand?: string | null }): Project {
  const root = join(base, name, "app");
  mkdirSync(root, { recursive: true });
  git(root, ["init", "-q", "-b", "main"]);
  writeFileSync(join(root, "README.md"), "line one\nline two\n");
  writeFileSync(join(root, "shared.txt"), "shared\n");
  git(root, ["add", "-A"]);
  git(root, ["commit", "-q", "-m", "Start project"]);
  let remote: string | null = null;
  if (options.remote) {
    remote = join(base, name, "remote.git");
    execFileSync("git", ["init", "-q", "--bare", "-b", "main", remote], { env: scriptEnv });
    git(root, ["remote", "add", "origin", remote]);
    git(root, ["push", "-q", "origin", "main"]);
  }
  db.prepare("INSERT INTO projection_channels(channel_id, channel_json) VALUES (?, ?)").run(
    name,
    JSON.stringify({ name, archived: false, leadAgentId: "lead", members: [{ agentId: "builder" }] }),
  );
  store.insert({
    channelId: name,
    rootPath: root,
    mainBranch: "main",
    mode: "slpc",
    testCommand: options.testCommand ?? null,
    doneWhen: null,
    threadLimit: 4,
    models: { light: null, medium: null, heavy: null },
    createdAt: now,
    updatedAt: now,
  });
  return { channelId: name, root, remote };
}

function projectOf(project: Project) {
  const row = store.get(project.channelId);
  if (!row) throw new Error("project row missing");
  return row;
}

function snapshot(project: Project) {
  return {
    rootHead: git(project.root, ["rev-parse", "HEAD"]),
    rootStatus: git(project.root, ["status", "--porcelain"]),
    remoteMain:
      project.remote === null ? null : git(project.root, ["ls-remote", "origin", "refs/heads/main"]).split("\t")[0],
  };
}

async function startTask(project: Project, title: string, files: Record<string, string>) {
  const itemId = nextItem++;
  db.prepare(
    `INSERT INTO slpc_work_items(id, type, title, state, channel_id, approved_at, goal, acceptance_criteria, created_at, updated_at)
     VALUES (?, 'Task', ?, 'Active', ?, ?, 0, 'Works', ?, ?)`,
  ).run(itemId, title, project.channelId, now, now, now);
  const task = await settle(
    git_.openTask({
      root: project.root,
      mainBranch: "main",
      projectId: project.channelId,
      itemId: String(itemId),
      title,
    }),
  );
  for (const [file, content] of Object.entries(files)) writeFileSync(join(task.path, file), content);
  if (Object.keys(files).length > 0) {
    git(task.path, ["add", "-A"]);
    git(task.path, ["commit", "-q", "-m", title]);
  }
  const headSha = git(task.path, ["rev-parse", "HEAD"]);
  const run: ProjectRunRow = {
    runId: `run-${itemId}`,
    channelId: project.channelId,
    itemId: String(itemId),
    agentId: "builder",
    threadTaskId: null,
    round: 1,
    difficulty: "light",
    worktreePath: task.path,
    branch: task.branch,
    baseSha: task.baseSha,
    headSha,
    state: "waiting",
    error: null,
    landedSha: null,
    added: 1,
    removed: 0,
    startedAt: now,
    endedAt: null,
  };
  store.saveRun(run);
  return { itemId, run, headSha, path: task.path };
}

function column(sql: string, ...args: Array<string | number>): DynamicRecord | null {
  return databaseRow(db.prepare(sql).get(...args));
}

function itemState(itemId: number): string | undefined {
  const row = column("SELECT state FROM slpc_work_items WHERE id = ?", itemId);
  return row === null ? undefined : requiredStringColumn(row, "state");
}

function runOf(itemId: number): ProjectRunRow {
  const row = column("SELECT channel_id FROM project_runs WHERE item_id = ?", String(itemId));
  const run = row === null ? null : store.latestRun(requiredStringColumn(row, "channel_id"), String(itemId));
  if (!run) throw new Error("run missing");
  return run;
}

function runState(runId: string): string {
  const row = column("SELECT state FROM project_runs WHERE run_id = ?", runId);
  return row === null ? "" : requiredStringColumn(row, "state");
}

function runError(runId: string): string | null {
  const row = column("SELECT error FROM project_runs WHERE run_id = ?", runId);
  return row === null ? null : optionalStringColumn(row, "error");
}

async function rejects(work: Promise<unknown>): Promise<string> {
  try {
    await work;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  throw new Error("expected the approval to be refused");
}

try {
  await scenario("success with a remote: push, close the item, remove the work copy", async () => {
    const project = makeProject("success", { remote: true });
    const task = await startTask(project, "Add export", { "export.txt": "rows\n" });
    const before = snapshot(project);
    const size = await approval.worktreeSize(projectOf(project), task.itemId);
    assert.ok(size > 0);
    await approval.approve(projectOf(project), {
      channelId: project.channelId,
      itemId: task.itemId,
      headSha: task.headSha,
    });
    const after = snapshot(project);
    const landed = runOf(task.itemId);
    assert.equal(landed.state, "landed");
    assert.equal(after.remoteMain, landed.landedSha);
    assert.notEqual(after.remoteMain, before.remoteMain);
    git(project.root, ["merge-base", "--is-ancestor", task.headSha, after.remoteMain ?? ""]);
    assert.equal(after.rootHead, before.rootHead);
    assert.equal(after.rootStatus, before.rootStatus);
    assert.equal(itemState(task.itemId), "Closed");
    assert.equal(existsSync(task.path), false);
  });

  await scenario(
    "commit added after review is refused; approval waits for the scheduler to review the new commit",
    async () => {
      const project = makeProject("stale", { remote: true });
      const task = await startTask(project, "Add notes", { "notes.txt": "a\n" });
      writeFileSync(join(task.path, "notes.txt"), "a\nb\n");
      git(task.path, ["commit", "-q", "-am", "More notes"]);
      const before = snapshot(project);
      await rejects(
        approval.approve(projectOf(project), {
          channelId: project.channelId,
          itemId: task.itemId,
          headSha: task.headSha,
        }),
      );
      assert.deepEqual(snapshot(project), before);
      assert.equal(runOf(task.itemId).state, "waiting");
      const newHead = git(task.path, ["rev-parse", "HEAD"]);
      await rejects(
        approval.approve(projectOf(project), { channelId: project.channelId, itemId: task.itemId, headSha: newHead }),
      );
      assert.equal(runOf(task.itemId).state, "waiting");
      const reviewed = runOf(task.itemId);
      store.updateRun({ ...reviewed, headSha: newHead });
      await approval.approve(projectOf(project), {
        channelId: project.channelId,
        itemId: task.itemId,
        headSha: newHead,
      });
      assert.equal(runOf(task.itemId).state, "landed");
    },
  );

  await scenario("work copy with uncommitted changes is refused", async () => {
    const project = makeProject("dirty-task", { remote: true });
    const task = await startTask(project, "Loose edit", { "loose.txt": "x\n" });
    writeFileSync(join(task.path, "loose.txt"), "changed but not committed\n");
    const before = snapshot(project);
    await rejects(
      approval.approve(projectOf(project), {
        channelId: project.channelId,
        itemId: task.itemId,
        headSha: task.headSha,
      }),
    );
    assert.deepEqual(snapshot(project), before);
    assert.equal(runOf(task.itemId).state, "waiting");
  });

  await scenario("conflict with the latest main: refused, remote unchanged, files named", async () => {
    const project = makeProject("conflict", { remote: true });
    const task = await startTask(project, "Change line one", { "README.md": "line one from task\nline two\n" });
    writeFileSync(join(project.root, "README.md"), "line one from main\nline two\n");
    git(project.root, ["commit", "-q", "-am", "Main edit"]);
    git(project.root, ["push", "-q", "origin", "main"]);
    const before = snapshot(project);
    const message = await rejects(
      approval.approve(projectOf(project), {
        channelId: project.channelId,
        itemId: task.itemId,
        headSha: task.headSha,
      }),
    );
    assert.match(message, /README\.md/);
    assert.deepEqual(snapshot(project), before);
    assert.equal(runOf(task.itemId).state, "waiting");
    assert.match(runError(task.run.runId) ?? "", /README\.md/);
    assert.equal(itemState(task.itemId), "Active");
  });

  await scenario("failing tests: refused, nothing pushed", async () => {
    const project = makeProject("tests", { remote: true, testCommand: "false" });
    const task = await startTask(project, "Add flag", { "flag.txt": "on\n" });
    const before = snapshot(project);
    await rejects(
      approval.approve(projectOf(project), {
        channelId: project.channelId,
        itemId: task.itemId,
        headSha: task.headSha,
      }),
    );
    assert.deepEqual(snapshot(project), before);
    assert.equal(runOf(task.itemId).state, "waiting");
  });

  await scenario("remote refuses the push: refused, remote unchanged", async () => {
    const project = makeProject("refused", { remote: true });
    const hook = join(project.remote ?? "", "hooks", "pre-receive");
    writeFileSync(hook, "#!/bin/sh\necho refused >&2\nexit 1\n");
    chmodSync(hook, 0o755);
    const task = await startTask(project, "Add badge", { "badge.txt": "b\n" });
    const before = snapshot(project);
    await rejects(
      approval.approve(projectOf(project), {
        channelId: project.channelId,
        itemId: task.itemId,
        headSha: task.headSha,
      }),
    );
    assert.deepEqual(snapshot(project), before);
    assert.equal(runOf(task.itemId).state, "waiting");
  });

  await scenario("no remote, clean folder: main of the folder moves to the tested commit", async () => {
    const project = makeProject("local-clean", { remote: false });
    const task = await startTask(project, "Add local file", { "local.txt": "l\n" });
    const before = snapshot(project);
    await approval.approve(projectOf(project), {
      channelId: project.channelId,
      itemId: task.itemId,
      headSha: task.headSha,
    });
    const after = snapshot(project);
    assert.notEqual(after.rootHead, before.rootHead);
    assert.equal(after.rootHead, runOf(task.itemId).landedSha);
    assert.equal(after.rootStatus, "");
    assert.equal(existsSync(join(project.root, "local.txt")), true);
  });

  await scenario("no remote, dirty folder: refused, folder untouched", async () => {
    const project = makeProject("local-dirty", { remote: false });
    const task = await startTask(project, "Add other file", { "other.txt": "o\n" });
    writeFileSync(join(project.root, "scratch.txt"), "not mine\n");
    const before = snapshot(project);
    await rejects(
      approval.approve(projectOf(project), {
        channelId: project.channelId,
        itemId: task.itemId,
        headSha: task.headSha,
      }),
    );
    assert.deepEqual(snapshot(project), before);
    assert.equal(readFile(join(project.root, "scratch.txt")), "not mine\n");
    assert.equal(runOf(task.itemId).state, "waiting");
  });

  await scenario("two tasks approved one after another both reach the remote", async () => {
    const project = makeProject("two", { remote: true });
    const first = await startTask(project, "First task", { "first.txt": "1\n" });
    const second = await startTask(project, "Second task", { "second.txt": "2\n" });
    await approval.approve(projectOf(project), {
      channelId: project.channelId,
      itemId: first.itemId,
      headSha: first.headSha,
    });
    await approval.approve(projectOf(project), {
      channelId: project.channelId,
      itemId: second.itemId,
      headSha: second.headSha,
    });
    const remoteMain = snapshot(project).remoteMain ?? "";
    git(project.root, ["merge-base", "--is-ancestor", first.headSha, remoteMain]);
    git(project.root, ["merge-base", "--is-ancestor", second.headSha, remoteMain]);
    assert.equal(runOf(first.itemId).state, "landed");
    assert.equal(runOf(second.itemId).state, "landed");
  });

  await scenario("app stopped after the push: reopening finds the commit on main and does not push again", async () => {
    const project = makeProject("interrupted", { remote: true });
    const task = await startTask(project, "Add summary", { "summary.txt": "s\n" });
    const landed = await settle(
      git_.land({
        root: project.root,
        mainBranch: "main",
        task: { root: project.root, path: task.path, branch: task.run.branch, baseSha: task.run.baseSha },
        approvedSha: task.headSha,
        testCommand: null,
        push: true,
      }),
    );
    const pushed = snapshot(project).remoteMain;
    assert.equal(pushed, landed.sha);
    await approval.approve(projectOf(project), {
      channelId: project.channelId,
      itemId: task.itemId,
      headSha: task.headSha,
    });
    assert.equal(snapshot(project).remoteMain, pushed);
    assert.equal(runOf(task.itemId).state, "landed");
    assert.equal(runOf(task.itemId).landedSha, task.headSha);
  });

  await scenario("send back needs a reason, then the bot resumes the task in Doing", async () => {
    const project = makeProject("send-back", { remote: true });
    const task = await startTask(project, "Fix copy", { "copy.txt": "c\n" });
    const message = await rejects(
      approval.sendBack(projectOf(project), { channelId: project.channelId, itemId: task.itemId, reason: "  " }),
    );
    assert.match(message, /reason/i);
    resumed.length = 0;
    await approval.sendBack(projectOf(project), {
      channelId: project.channelId,
      itemId: task.itemId,
      reason: "Add the test",
    });
    assert.deepEqual(resumed, [{ itemId: String(task.itemId), reason: "Add the test", state: "running" }]);
    assert.equal(itemState(task.itemId), "Active");
    assert.equal(runState(task.run.runId), "running");
  });

  await scenario("an open work copy cannot be removed; a dropped one is removed after the human click", async () => {
    const project = makeProject("remove", { remote: true });
    const task = await startTask(project, "Add footer", { "footer.txt": "f\n" });
    await rejects(approval.removeWorktree(projectOf(project), task.itemId));
    assert.equal(existsSync(task.path), true);
    db.prepare("UPDATE project_runs SET state = 'dropped' WHERE run_id = ?").run(task.run.runId);
    writeFileSync(join(task.path, "unfinished.txt"), "wip\n");
    await approval.removeWorktree(projectOf(project), task.itemId);
    assert.equal(existsSync(task.path), false);
  });

  await scenario("files outside the work copy are refused", async () => {
    const project = makeProject("files", { remote: true });
    const task = await startTask(project, "Add link", { "link-target.txt": "t\n" });
    symlinkSync("/etc", join(task.path, "outside"));
    for (const path of ["../../README.md", "/etc/hosts", "outside/hosts", ""]) {
      await rejects(approval.worktreeFile(projectOf(project), task.itemId, path));
    }
    const inside = await approval.worktreeFile(projectOf(project), task.itemId, "link-target.txt");
    assert.equal(inside, join(realpathSync(task.path), "link-target.txt"));
  });

  await scenario("a task with no commits is marked done without a push", async () => {
    const project = makeProject("no-commits", { remote: true });
    const task = await startTask(project, "Research only", {});
    assert.equal(task.headSha, task.run.baseSha);
    const before = snapshot(project);
    await approval.approve(projectOf(project), {
      channelId: project.channelId,
      itemId: task.itemId,
      headSha: task.headSha,
    });
    assert.deepEqual(snapshot(project), before);
    assert.equal(runOf(task.itemId).state, "landed");
    assert.equal(runOf(task.itemId).landedSha, null);
    assert.equal(itemState(task.itemId), "Closed");
    assert.equal(existsSync(task.path), false);
  });

  await scenario("a work copy that cannot be removed after landing is kept, and the reason is stored", async () => {
    const project = makeProject("kept", { remote: true });
    const task = await startTask(project, "Add banner", { "banner.txt": "b\n" });
    const keeping = createProjectApproval({
      database: db,
      store,
      git: { ...git_, closeTask: () => Effect.fail(projectGitError("dirty")) },
      bot,
      rules,
      changed: () => undefined,
      now: () => now,
    });
    await keeping.approve(projectOf(project), {
      channelId: project.channelId,
      itemId: task.itemId,
      headSha: task.headSha,
    });
    assert.equal(runOf(task.itemId).state, "landed");
    assert.match(runError(task.run.runId) ?? "", /^BrewBot kept the work copy of this task\./);
    assert.equal(existsSync(task.path), true);
  });

  await scenario("a failed resume puts the item back to its previous state", async () => {
    const project = makeProject("resume-fails", { remote: true });
    const task = await startTask(project, "Fix label", { "label.txt": "l\n" });
    db.prepare("UPDATE slpc_work_items SET state = 'Resolved' WHERE id = ?").run(task.itemId);
    const failing = createProjectApproval({
      database: db,
      store,
      git: git_,
      bot: {
        tick: async () => undefined,
        resume: async () => {
          throw new Error("bot offline");
        },
      },
      rules,
      changed: () => undefined,
      now: () => now,
    });
    const message = await rejects(
      failing.sendBack(projectOf(project), { channelId: project.channelId, itemId: task.itemId, reason: "Retry" }),
    );
    assert.equal(message, "bot offline");
    assert.equal(itemState(task.itemId), "Resolved");
    assert.equal(runState(task.run.runId), "waiting");
    assert.equal(runError(task.run.runId), "bot offline");
  });

  await scenario(
    "a rule from the send-back is added once, at the end of the Rules, before the bot resumes",
    async () => {
      const project = makeProject("rule-add", { remote: true });
      const task = await startTask(project, "Fix fee", { "fee.txt": "f\n" });
      instructions.set(project.channelId, "Keep tests green.\nWrite in Vietnamese.");
      resumed.length = 0;
      rulesAtResume.length = 0;
      await approval.sendBack(projectOf(project), {
        channelId: project.channelId,
        itemId: task.itemId,
        reason: "Add the test",
        rule: "Always write a test\nfor the fee function",
      });
      const expected = "Keep tests green.\nWrite in Vietnamese.\nAlways write a test for the fee function";
      assert.equal(instructions.get(project.channelId), expected);
      assert.deepEqual(rulesAtResume, [expected]);
      assert.equal(resumed.length, 1);
      assert.equal(itemState(task.itemId), "Active");
    },
  );

  await scenario("a rule that is already in the Rules is not added again", async () => {
    const project = makeProject("rule-same", { remote: true });
    const task = await startTask(project, "Fix tax", { "tax.txt": "t\n" });
    instructions.set(project.channelId, "Keep tests green.\nAlways write a test for the fee function");
    db.prepare("UPDATE project_runs SET state = 'waiting' WHERE run_id = ?").run(task.run.runId);
    await approval.sendBack(projectOf(project), {
      channelId: project.channelId,
      itemId: task.itemId,
      reason: "Again",
      rule: "Always write a test for the fee function",
    });
    assert.equal(instructions.get(project.channelId), "Keep tests green.\nAlways write a test for the fee function");
  });

  await scenario("a full Rules stops the send-back: nothing is saved, the task stays waiting", async () => {
    const project = makeProject("rule-full", { remote: true });
    const task = await startTask(project, "Fix rounding", { "round.txt": "r\n" });
    const full = "a".repeat(2000);
    instructions.set(project.channelId, full);
    resumed.length = 0;
    const message = await rejects(
      approval.sendBack(projectOf(project), {
        channelId: project.channelId,
        itemId: task.itemId,
        reason: "Round it",
        rule: "Round down",
      }),
    );
    assert.match(message, /rules are full/);
    assert.equal(instructions.get(project.channelId), full);
    assert.deepEqual(resumed, []);
    assert.equal(runState(task.run.runId), "waiting");
  });

  await scenario("a task that is not waiting saves no rule", async () => {
    const project = makeProject("rule-not-waiting", { remote: true });
    const task = await startTask(project, "Fix header", { "header.txt": "h\n" });
    instructions.set(project.channelId, "Existing rules");
    db.prepare("UPDATE project_runs SET state = 'running' WHERE run_id = ?").run(task.run.runId);
    await rejects(
      approval.sendBack(projectOf(project), {
        channelId: project.channelId,
        itemId: task.itemId,
        reason: "Fix it",
        rule: "Never saved",
      }),
    );
    assert.equal(instructions.get(project.channelId), "Existing rules");
  });

  await scenario("a failed resume keeps the task waiting; the retry adds the rule only once", async () => {
    const project = makeProject("rule-retry", { remote: true });
    const task = await startTask(project, "Fix spacing", { "space.txt": "s\n" });
    instructions.set(project.channelId, "Existing rules");
    const failing = createProjectApproval({
      database: db,
      store,
      git: git_,
      bot: {
        tick: async () => undefined,
        resume: async () => {
          throw new Error("bot offline");
        },
      },
      rules,
      changed: () => undefined,
      now: () => now,
    });
    const input = {
      channelId: project.channelId,
      itemId: task.itemId,
      reason: "Retry",
      rule: "Keep spacing at four",
    };
    assert.equal(await rejects(failing.sendBack(projectOf(project), input)), "bot offline");
    assert.equal(runState(task.run.runId), "waiting");
    resumed.length = 0;
    rulesAtResume.length = 0;
    await approval.sendBack(projectOf(project), input);
    assert.equal(instructions.get(project.channelId), "Existing rules\nKeep spacing at four");
    assert.deepEqual(rulesAtResume, ["Existing rules\nKeep spacing at four"]);
  });

  await scenario(
    "a person edits files: one commit in the work copy, and the project folder stays as it was",
    async () => {
      const project = makeProject("edit", { remote: true });
      const task = await startTask(project, "Fix names", { "a.txt": "one\r\ntwo\r\n", "é b.txt": "x\n" });
      db.prepare("UPDATE project_runs SET error = 'Test failed.' WHERE run_id = ?").run(task.run.runId);
      const before = snapshot(project);
      const row = projectOf(project);
      const listed = await approval.listFiles(row, task.itemId);
      assert.ok(listed.includes("a.txt") && listed.includes("é b.txt"));
      const first = await approval.readFile(row, task.itemId, "a.txt");
      const second = await approval.readFile(row, task.itemId, "é b.txt");
      ticked.length = 0;
      await approval.saveFiles(row, {
        channelId: project.channelId,
        itemId: task.itemId,
        headSha: task.headSha,
        files: [
          { path: "a.txt", hash: first.hash, text: "one\r\n2\r\n" },
          { path: "é b.txt", hash: second.hash, text: "" },
        ],
      });
      assert.equal(readFileSync(join(task.path, "a.txt"), "utf8"), "one\r\n2\r\n");
      assert.equal(git(task.path, ["status", "--porcelain"]), "");
      const commits = await settle(
        git_.commits({ root: project.root, path: task.path, branch: task.run.branch, baseSha: task.run.baseSha }),
      );
      assert.deepEqual(
        commits.map((commit) => commit.byPerson),
        [true, false],
      );
      assert.deepEqual([...(commits[0]?.files ?? [])].sort(), ["a.txt", "é b.txt"]);
      assert.equal(runError(task.run.runId), null);
      assert.deepEqual(ticked, [project.channelId]);
      assert.deepEqual(snapshot(project), before);
    },
  );

  await scenario("an edit is refused when the path, the file, the commit or the state is wrong", async () => {
    const project = makeProject("edit-refused", { remote: true });
    const task = await startTask(project, "Guard", { "a.txt": "a\n", "b.txt": "b\n" });
    const row = projectOf(project);
    const target = { channelId: project.channelId, itemId: task.itemId, headSha: task.headSha };
    for (const path of ["../../README.md", "/etc/hosts", ".git", ""])
      await rejects(approval.readFile(row, task.itemId, path));
    const a = await approval.readFile(row, task.itemId, "a.txt");
    const b = await approval.readFile(row, task.itemId, "b.txt");
    const wrongHash = await rejects(
      approval.saveFiles(row, {
        ...target,
        files: [
          { path: "a.txt", hash: a.hash, text: "changed\n" },
          { path: "b.txt", hash: a.hash, text: "changed\n" },
        ],
      }),
    );
    assert.match(wrongHash, /b\.txt changed on disk/);
    assert.equal(readFileSync(join(task.path, "a.txt"), "utf8"), "a\n");
    const edit = { path: "b.txt", hash: b.hash, text: "new\n" };
    await rejects(approval.saveFiles(row, { ...target, headSha: "0".repeat(40), files: [edit] }));
    await rejects(approval.saveFiles(row, { ...target, files: [{ ...edit, path: ".git" }] }));
    symlinkSync("/etc/hosts", join(task.path, "out"));
    symlinkSync(join(task.path, "a.txt"), join(task.path, "in"));
    for (const path of ["out", "in"]) await rejects(approval.readFile(row, task.itemId, path));
    await rejects(approval.saveFiles(row, { ...target, files: [edit] }));
    rmSync(join(task.path, "out"));
    rmSync(join(task.path, "in"));
    writeFileSync(join(task.path, "b.txt"), Buffer.from([0, 1, 2]));
    await rejects(approval.readFile(row, task.itemId, "b.txt"));
    writeFileSync(join(task.path, "b.txt"), "b\n");
    db.prepare("UPDATE project_runs SET state = 'running' WHERE run_id = ?").run(task.run.runId);
    await rejects(approval.saveFiles(row, { ...target, files: [edit] }));
    assert.equal(readFileSync(join(task.path, "b.txt"), "utf8"), "b\n");
    assert.equal(git(task.path, ["rev-parse", "HEAD"]), task.headSha);
  });

  process.stdout.write(`${results.join("\n")}\n${results.length} scenarios passed\n`);
} finally {
  db.close();
  rmSync(base, { recursive: true, force: true });
}

function readFile(path: string): string {
  return execFileSync("cat", [path], { encoding: "utf8" });
}
