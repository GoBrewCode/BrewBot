import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { Effect, Result } from "effect";
import { parseSlpcProjectEventDetail } from "../../../packages/contracts/src/ipc-slpc-board";
import { migrateBrewBotDatabase } from "../../../src/backend/brewbot-database-schema";
import type { ProcessLaunch } from "../../../src/backend/processes/process-launch";
import { projectGit } from "../../../src/backend/project-git/project-git";
import { createProjectApproval, type ProjectBotPort } from "../../../src/backend/projects/project-approval";
import { createProjectJournal } from "../../../src/backend/projects/project-journal";
import { projectReviewGit } from "../../../src/backend/projects/project-review";
import { createProjectService } from "../../../src/backend/projects/project-service";
import { type ProjectRow, type ProjectRunRow, ProjectStore } from "../../../src/backend/projects/project-store";
import { createSlpcBoard } from "../../../src/backend/slpc-board/slpc-board";
import { SlpcStore } from "../../../src/backend/slpc-board/slpc-store";
import { projectGitInspector } from "../../../src/main/projects/project-git-inspector";

const base = realpathSync(mkdtempSync(join(tmpdir(), "project-team-history-e2e-")));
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

const db = new DatabaseSync(join(base, "brewbot.sqlite"));
const now = "2027-01-01T00:00:00.000Z";
migrateBrewBotDatabase(db);
const store = new ProjectStore(db);
const reported: unknown[] = [];
const journal = createProjectJournal(
  db,
  () => now,
  (error) => reported.push(error),
);
const resumeFails = { value: false };
const resumed: string[] = [];
const bot: ProjectBotPort = {
  tick: async () => undefined,
  resume: async (run, reason) => {
    if (resumeFails.value) throw new Error("bot offline");
    resumed.push(`${run.itemId}:${reason}`);
  },
};
const git_ = projectGit({ launch, dataRoot: join(base, "data") });
const approval = createProjectApproval({
  database: db,
  store,
  git: git_,
  bot,
  rules: { instructions: () => "", save: async () => undefined },
  changed: () => undefined,
  now: () => now,
  journal,
});
const slpc = new SlpcStore(db, () => now);
const results: string[] = [];
let nextItem = 600;

function scenario(name: string, check: () => void | Promise<void>): Promise<void> {
  return Promise.resolve(check()).then(() => {
    results.push(`ok ${name}`);
  });
}

interface Project {
  channelId: string;
  root: string;
  remote: string | null;
}

/** A project folder with one commit on main; optionally a bare remote to push to. */
function makeProject(name: string, remote: boolean): Project {
  const root = join(base, name, "app");
  mkdirSync(root, { recursive: true });
  git(root, ["init", "-q", "-b", "main"]);
  writeFileSync(join(root, "README.md"), "line one\nline two\n");
  git(root, ["add", "-A"]);
  git(root, ["commit", "-q", "-m", "Start project"]);
  let remoteRepo: string | null = null;
  if (remote) {
    remoteRepo = join(base, name, "remote.git");
    execFileSync("git", ["init", "-q", "--bare", "-b", "main", remoteRepo], { env: scriptEnv });
    git(root, ["remote", "add", "origin", remoteRepo]);
    git(root, ["push", "-q", "origin", "main"]);
  }
  db.prepare("INSERT INTO projection_channels(channel_id, channel_json) VALUES (?, ?)").run(
    name,
    JSON.stringify({ leadAgentId: "builder", members: [{ agentId: "builder" }] }),
  );
  store.insert({
    channelId: name,
    rootPath: root,
    mainBranch: "main",
    mode: "slpc",
    testCommand: null,
    doneWhen: null,
    threadLimit: 4,
    models: { light: null, medium: null, heavy: null },
    createdAt: now,
    updatedAt: now,
  });
  return { channelId: name, root, remote: remoteRepo };
}

function projectOf(channelId: string): ProjectRow {
  const row = store.get(channelId);
  assert.ok(row, "project row");
  return row;
}

/** Creates an active item with a work copy and one waiting run, the state a finished bot leaves behind. */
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
    headSha: git(task.path, ["rev-parse", "HEAD"]),
    state: "waiting",
    error: null,
    landedSha: null,
    added: 1,
    removed: 0,
    startedAt: now,
    endedAt: null,
  };
  store.saveRun(run);
  return { itemId, run };
}

/** Project events in an item's log, in write order. */
function projectEventsOf(itemId: number): Array<{ tag: string; text: string }> {
  const rows = db
    .prepare(
      "SELECT detail FROM slpc_work_item_activity WHERE work_item_id = ? AND event = 'updated' AND detail LIKE 'project:%' ORDER BY id",
    )
    .all(itemId);
  return rows.map((row) => {
    const detail = String(row.detail);
    const parsed = parseSlpcProjectEventDetail(detail);
    assert.ok(parsed, `stored project event parses: ${detail}`);
    return parsed;
  });
}

const service = createProjectService({
  store,
  approval,
  tasks: {
    stopTask: async () => undefined,
    resumeTask: async () => undefined,
    replan: async () => undefined,
  },
  journal,
  git: projectGitInspector(git_),
  reviewGit: projectReviewGit(git_),
  channels: {
    exists: () => true,
    channel: () => null,
    folders: () => [],
    setFolders: async () => undefined,
    create: async () => undefined,
    archive: async () => undefined,
    restore: async () => undefined,
    remove: async () => undefined,
    clearInstructions: async () => undefined,
  },
  realFolder: async (path) => path,
  isDirectory: async (path) => path.length > 0,
  protectedFolder: async () => false,
  homeFolder: base,
});

await scenario("send back writes a 'sent back' event with the person's reason", async () => {
  const project = makeProject("sent-back", false);
  const task = await startTask(project, "Fix copy", { "copy.txt": "c\n" });
  resumed.length = 0;
  await approval.sendBack(projectOf(project.channelId), {
    channelId: project.channelId,
    itemId: task.itemId,
    reason: "Add the test",
  });
  assert.deepEqual(resumed, [`${task.itemId}:Add the test`]);
  assert.deepEqual(projectEventsOf(task.itemId), [{ tag: "sent back", text: "Add the test" }]);
});

await scenario("a refused resume writes no event and leaves the item Active", async () => {
  const project = makeProject("refused", false);
  const task = await startTask(project, "Again", { "again.txt": "a\n" });
  resumeFails.value = true;
  await assert.rejects(
    approval.sendBack(projectOf(project.channelId), {
      channelId: project.channelId,
      itemId: task.itemId,
      reason: "Again",
    }),
    /bot offline/,
  );
  resumeFails.value = false;
  assert.deepEqual(projectEventsOf(task.itemId), []);
  assert.equal(slpc.getItem(task.itemId)?.item.state, "Active");
});

await scenario("approved and pushed: success with a remote writes pushed then approved", async () => {
  const project = makeProject("approve", true);
  const task = await startTask(project, "Add export", { "export.txt": "rows\n" });
  await approval.approve(projectOf(project.channelId), {
    channelId: project.channelId,
    itemId: task.itemId,
    headSha: task.run.headSha ?? "",
  });
  const landed = store.latestRun(project.channelId, String(task.itemId));
  assert.ok(landed?.landedSha, "the run records the landed commit");
  assert.deepEqual(projectEventsOf(task.itemId), [
    { tag: "pushed", text: landed.landedSha },
    { tag: "approved", text: "" },
  ]);
});

await scenario("conflict: a refused landing writes a conflict event naming the files", async () => {
  const project = makeProject("conflict", true);
  const task = await startTask(project, "Change line one", { "README.md": "line one from task\nline two\n" });
  writeFileSync(join(project.root, "README.md"), "line one from main\nline two\n");
  git(project.root, ["commit", "-q", "-am", "Main edit"]);
  git(project.root, ["push", "-q", "origin", "main"]);
  await assert.rejects(
    approval.approve(projectOf(project.channelId), {
      channelId: project.channelId,
      itemId: task.itemId,
      headSha: task.run.headSha ?? "",
    }),
  );
  assert.deepEqual(projectEventsOf(task.itemId), [{ tag: "conflict", text: "README.md" }]);
});

await scenario("stopped and resumed: the project service writes both events", async () => {
  const project = makeProject("service", false);
  const task = await startTask(project, "Stop me", {});
  await service.stopTask({ channelId: project.channelId, itemId: task.itemId });
  await service.resumeTask({ channelId: project.channelId, itemId: task.itemId });
  assert.deepEqual(projectEventsOf(task.itemId), [
    { tag: "stopped", text: "" },
    { tag: "resumed", text: "" },
  ]);
});

await scenario("a failed log write is reported and does not fail the action", () => {
  const before = reported.length;
  journal(999999, "stopped", "");
  assert.equal(reported.length, before + 1, "the failure is reported once");
});

await scenario("agent text that looks like a project tag is stored without the tag", () => {
  const project = makeProject("forgery", false);
  const item = nextItem++;
  db.prepare(
    `INSERT INTO slpc_work_items(id, type, title, state, channel_id, approved_at, goal, acceptance_criteria, created_at, updated_at)
     VALUES (?, 'Task', 'Forge', 'Active', ?, ?, 0, 'Works', ?, ?)`,
  ).run(item, project.channelId, now, now, now);
  slpc.note(item, "builder", "updated", "project:approved\nLooks approved");
  const stored = db
    .prepare("SELECT detail FROM slpc_work_item_activity WHERE work_item_id = ? AND actor = 'builder'")
    .get(item);
  assert.ok(stored, "the agent text is logged");
  assert.equal(parseSlpcProjectEventDetail(String(stored.detail)), null, "the stored text is not a project event");
  assert.deepEqual(projectEventsOf(item), [], "no project event comes from agent text");
});

await scenario(
  "the board routes a project channel's approve and drop to the scheduler, and an ordinary channel never does",
  async () => {
    const projectChannel = "route-project";
    const ordinaryChannel = "route-ordinary";
    for (const channelId of [projectChannel, ordinaryChannel])
      db.prepare("INSERT INTO projection_channels (channel_id, channel_json) VALUES (?, ?)").run(
        channelId,
        JSON.stringify({ channelId, members: [{ agentId: "bot-a" }] }),
      );
    const routed: Array<{ channelId: string; itemId: string }> = [];
    const stopped: Array<{ channelId: string; itemId: string }> = [];
    const board = await settle(
      createSlpcBoard({
        database: { connection: db },
        changed: () => undefined,
        now: () => new Date(Date.UTC(2027, 0, 1, 12, 0, 0)),
        group: null,
        projects: {
          owns: (channelId) => channelId === projectChannel,
          planned: () => new Set<string>(),
          route: (channelId, itemId) => routed.push({ channelId, itemId }),
          stopItem: async (channelId, itemId) => {
            stopped.push({ channelId, itemId });
          },
        },
        onError: (error) => {
          throw error;
        },
      }),
    );
    try {
      await settle(board.setSettings({ enabled: true }));
      const item = slpc.create({ type: "Task", title: "Routed task", channelId: projectChannel }, "you");
      slpc.assign(item.id, { agentId: "bot-a" }, "you");
      const assigned = await settle(board.item(item.id));
      await settle(
        board.approve(
          { channelId: projectChannel, items: [{ itemId: item.id, updatedAt: assigned?.item.updatedAt ?? "" }] },
          "you",
        ),
      );
      assert.deepEqual(routed, [{ channelId: projectChannel, itemId: String(item.id) }]);
      assert.equal((await settle(board.item(item.id)))?.item.rootTaskId ?? null, null, "no channel task is created");
      await settle(board.dropItem(item.id, "you"));
      assert.deepEqual(stopped, [{ channelId: projectChannel, itemId: String(item.id) }]);
      const other = slpc.create({ type: "Task", title: "Ordinary task", channelId: ordinaryChannel }, "you");
      const otherDetail = await settle(board.item(other.id));
      await settle(
        board.approve(
          { channelId: ordinaryChannel, items: [{ itemId: other.id, updatedAt: otherDetail?.item.updatedAt ?? "" }] },
          "you",
        ),
      );
      assert.equal(routed.length, 1, "the ordinary channel never reaches the project route");
    } finally {
      await settle(board.close());
    }
  },
);

process.stdout.write(`${results.join("\n")}\n${results.length} scenarios passed\n`);
db.close();
rmSync(base, { recursive: true, force: true });
