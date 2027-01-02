import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { Effect, Result } from "effect";
import { migrateBrewBotDatabase } from "../../../src/backend/brewbot-database-schema";
import type { ProcessLaunch } from "../../../src/backend/processes/process-launch";
import { projectGit } from "../../../src/backend/project-git/project-git";
import { createProjectApproval } from "../../../src/backend/projects/project-approval";
import { projectReviewGit } from "../../../src/backend/projects/project-review";
import { createProjectService } from "../../../src/backend/projects/project-service";
import { type ProjectRunRow, ProjectStore } from "../../../src/backend/projects/project-store";
import { parseProjectReviewInput } from "../../../src/main/ipc/project-inputs";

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

async function run<A>(effect: Effect.Effect<A, unknown>): Promise<A> {
  const result = await Effect.runPromise(Effect.result(effect));
  if (Result.isFailure(result)) throw result.failure;
  return result.success;
}

const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;
const base = realpathSync(mkdtempSync(join(tmpdir(), "project-activity-e2e-")));
const root = join(base, "app");
const otherRoot = join(base, "other-app");
const db = new DatabaseSync(join(base, "brewbot.sqlite"));
const results: string[] = [];

try {
  mkdirSync(root, { recursive: true });
  git(root, ["init", "-q", "-b", "main", root]);
  git(root, ["config", "core.hooksPath", join(base, "no-hooks")]);
  writeFileSync(join(root, "README.md"), "line one\n");
  git(root, ["add", "-A"]);
  git(root, ["commit", "-q", "-m", "Initial"]);

  migrateBrewBotDatabase(db);
  const now = new Date().toISOString();
  const channelJson = (members: string[], lead: string) =>
    JSON.stringify({ name: "x", archived: false, leadAgentId: lead, members: members.map((agentId) => ({ agentId })) });
  db.prepare("INSERT INTO projection_channels(channel_id, channel_json) VALUES ('ops', ?)").run(
    channelJson(["builder", "lead"], "lead"),
  );
  db.prepare("INSERT INTO projection_channels(channel_id, channel_json) VALUES ('other', ?)").run(
    channelJson(["lead"], "lead"),
  );
  const insertItem = db.prepare(
    `INSERT INTO slpc_work_items(id, type, title, state, channel_id, approved_at, goal, task_outcome, root_task_id,
       acceptance_criteria, created_at, updated_at)
     VALUES (?, 'Task', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  insertItem.run(1, "Add export", "Active", "ops", now, 0, null, null, "Exports rows\nKeeps the date", now, now);
  db.prepare(
    "INSERT INTO slpc_work_items(id, type, title, state, channel_id, approved_at, goal, acceptance_criteria, created_at, updated_at) VALUES (2, 'Task', 'Broken task', 'Active', 'ops', ?, 0, '', ?, '2000-01-01T00:00:00.000Z')",
  ).run(now, now);
  insertItem.run(5, "Other task", "Active", "other", now, 0, null, null, "Other criteria", now, now);
  // Not approved yet: a plan item. A goal is never a task, so it must appear in neither list.
  insertItem.run(6, "Draft plan", "New", "ops", null, 0, null, null, "Draft criteria", now, now);
  insertItem.run(7, "Plan goal", "New", "ops", null, 1, null, null, "", now, now);
  db.prepare(
    "INSERT INTO slpc_work_item_activity(work_item_id, actor, event, detail, created_at) VALUES (5, 'lead', 'review', 'other project comment', ?)",
  ).run(now);

  const store = new ProjectStore(db);
  const projectRow = (channelId: string, rootPath: string) => ({
    channelId,
    rootPath,
    mainBranch: "main",
    mode: "simple" as const,
    testCommand: null,
    doneWhen: null,
    threadLimit: 4,
    models: { light: null, medium: null, heavy: null },
    createdAt: now,
    updatedAt: now,
  });
  store.insert(projectRow("ops", root));
  store.insert(projectRow("other", otherRoot));

  const gitCore = projectGit({ launch, dataRoot: join(base, "data") });
  const task = await run(
    gitCore.openTask({ root, mainBranch: "main", projectId: "ops", itemId: "1", title: "Add export" }),
  );
  writeFileSync(join(task.path, "export.txt"), "rows\n");
  const sha = await run(gitCore.commitTask(task, { message: "Add export", author: "builder" }));
  assert.ok(sha, "commit sha");
  const runRow = (overrides: Partial<ProjectRunRow>): ProjectRunRow => ({
    runId: "run-1",
    channelId: "ops",
    itemId: "1",
    agentId: "builder",
    threadTaskId: null,
    round: 1,
    difficulty: "light",
    worktreePath: task.path,
    branch: task.branch,
    baseSha: task.baseSha,
    headSha: sha,
    state: "waiting",
    error: null,
    landedSha: null,
    added: 1,
    removed: 0,
    startedAt: now,
    endedAt: null,
    ...overrides,
  });
  store.saveRun(runRow({}));
  store.recordCommits([
    {
      sha,
      channelId: "ops",
      runId: "run-1",
      itemId: "1",
      agentId: "builder",
      subject: "Add export",
      added: 1,
      removed: 0,
      committedAt: now,
    },
  ]);
  store.saveRun(
    runRow({
      runId: "run-2",
      itemId: "2",
      worktreePath: join(base, "missing"),
      branch: "task/2-broken",
      headSha: null,
      state: "failed",
      error: "boom",
      endedAt: now,
    }),
  );

  const inspect = async () => ({
    kind: "git" as const,
    root,
    mainRoot: root,
    isRoot: true,
    isLinkedWorktree: false,
    defaultBranch: "main",
    hasRemote: false,
    hasCommits: true,
  });
  const serviceAt = (nowIso: string) =>
    createProjectService({
      store,
      tasks: { stopTask: async () => undefined, resumeTask: async () => undefined, replan: async () => undefined },
      git: { inspect, init: async () => undefined, hasBranch: async () => true },
      reviewGit: projectReviewGit(gitCore),
      channels: {
        exists: () => true,
        channel: () => ({ name: "x", archived: false }),
        folders: () => [root],
        setFolders: async () => undefined,
        create: async () => undefined,
        archive: async () => undefined,
        restore: async () => undefined,
        remove: async () => undefined,
        clearInstructions: async () => undefined,
      },
      realFolder: async (path) => path,
      isDirectory: async () => true,
      protectedFolder: async () => false,
      homeFolder: join(base, "home"),
      now: () => nowIso,
      approval: createProjectApproval({
        database: db,
        store,
        git: gitCore,
        bot: { tick: async () => undefined, resume: async () => undefined },
        rules: { instructions: () => "", save: async () => undefined },
        changed: () => undefined,
        now: () => nowIso,
      }),
    });
  const service = serviceAt(now);

  const overviews = await service.overview();
  const ops = overviews.find((entry) => entry.channelId === "ops");
  assert.ok(ops, "overview row for ops");
  assert.equal(overviews.length, 2);
  assert.deepEqual(ops.agentIds, ["builder", "lead"]);
  assert.equal(ops.leadAgentId, "lead");
  assert.equal(ops.doing, "Add export");
  assert.equal(ops.commitsToday, 1);
  assert.equal(ops.doneToday, 0);
  assert.equal(ops.needsYou, 1);
  assert.equal(ops.criteria, null);
  results.push("overview: two projects, agents, lead, doing, commitsToday=1, needsYou=1, criteria null");
  assert.deepEqual(
    ops.needs,
    [{ itemId: 1, title: "Add export", agentId: "builder", step: "ready", reason: null, reviewable: true }],
    "needs lists the waiting task with its owner and step",
  );
  assert.deepEqual(
    ops.planItems,
    [{ itemId: 6, title: "Draft plan", updatedAt: now }],
    "planItems: pending task, no goal",
  );
  assert.equal(
    overviews.find((entry) => entry.channelId === "other")?.planItems.length,
    0,
    "other project has no plan items",
  );
  results.push("needs: waiting task with owner and step; planItems: pending task only, goal excluded");

  const activity = await service.activity("ops");
  assert.equal(activity.commits24h, 1);
  assert.equal(activity.hourly.length, 24);
  assert.equal(activity.daily.length, 14);
  assert.equal(
    activity.hourly.reduce((sum, count) => sum + count, 0),
    1,
  );
  assert.equal(
    activity.daily.reduce((sum, count) => sum + count, 0),
    1,
  );
  assert.equal(activity.threadLimit, 4);
  assert.deepEqual(activity.cells.map((cell) => cell.kind).sort(), ["commit", "error"]);
  results.push("activity: 24 hourly and 14 daily buckets count the commit; cells are commit + error");

  const review = await service.review({ channelId: "ops", itemId: 1 });
  assert.equal(review.blocked, null);
  assert.equal(review.headSha, sha);
  assert.equal(review.branch, task.branch);
  assert.equal(review.files.length, 1);
  assert.equal(review.files[0]?.path, "export.txt");
  assert.equal(review.commits.length, 1);
  assert.deepEqual(
    review.criteria.map((criterion) => criterion.text),
    ["Exports rows", "Keeps the date"],
  );
  assert.equal(review.tests.state, "none");
  results.push("review: one file, one commit, headSha = HEAD, criteria from the item, tests none");

  const noRun = await service.review({ channelId: "ops", itemId: 5 }).catch((error: unknown) => error);
  assert.ok(noRun instanceof Error && /does not belong/.test(noRun.message), "item of another project is refused");
  const other = await service.review({ channelId: "other", itemId: 5 });
  assert.deepEqual(other.comments, ["other project comment"]);
  assert.ok(other.blocked, "other project item has no work copy");
  const ownOnly = await service.review({ channelId: "ops", itemId: 1 });
  assert.deepEqual(ownOnly.comments, []);
  results.push("review: item of another project throws; its comments never reach this project");

  const missingItem = await service.review({ channelId: "ops", itemId: 99 }).catch((error: unknown) => error);
  assert.ok(missingItem instanceof Error, "unknown item is refused");
  const noRunReview = await service.review({ channelId: "other", itemId: 5 });
  assert.equal(noRunReview.agentId, "");
  assert.equal(noRunReview.branch, "");
  assert.ok(noRunReview.blocked, "no run sets blocked, so the screen can show --");
  results.push("review: no run gives agentId and branch empty with blocked set");

  const broken = await service.review({ channelId: "ops", itemId: 2 });
  assert.ok(broken.blocked, "run with a missing work copy is blocked");
  results.push("review: missing work copy is blocked with a reason");

  writeFileSync(join(task.path, "second.txt"), "more\n");
  const sha2 = await run(gitCore.commitTask(task, { message: "Second step", author: "builder" }));
  assert.ok(sha2 && sha2 !== sha, "second commit");
  const moved = await service.review({ channelId: "ops", itemId: 1 });
  assert.ok(moved.blocked?.includes("Review again"), `a commit after the review blocks it: ${moved.blocked}`);
  assert.equal(moved.headSha, sha, "headSha stays the reviewed commit, not the live HEAD");
  results.push("review: commit added after the review blocks it; the reviewed commit is still shown");

  writeFileSync(join(task.path, "scratch.txt"), "not committed\n");
  const dirty = await service.review({ channelId: "ops", itemId: 1 });
  assert.ok(dirty.blocked?.includes("not committed"), `dirty worktree is blocked: ${dirty.blocked}`);
  assert.equal(dirty.files.length, 0);
  rmSync(join(task.path, "scratch.txt"));
  const clean = await service.review({ channelId: "ops", itemId: 1 });
  assert.ok(
    clean.blocked?.includes("Review again"),
    "clean again it is still blocked until the scheduler reviews the new commit",
  );
  results.push("review: dirty worktree is blocked with a reason; clean it is still blocked until reviewed again");

  const insertExtra = db.prepare(
    `INSERT INTO slpc_work_items(id, type, title, state, channel_id, approved_at, goal, task_outcome, root_task_id,
       acceptance_criteria, created_at, updated_at)
     VALUES (?, 'Task', ?, ?, 'ops', ?, ?, ?, ?, '', ?, '2000-01-01T00:00:00.000Z')`,
  );
  const states: Array<[number, string, string, string | null, number, string | null, string | null]> = [
    [10, "New", "New", null, 0, null, null],
    [11, "Accepted", "Accepted", now, 0, null, null],
    [12, "Active failed", "Active", now, 0, "failed", null],
    [13, "Active cancelled", "Active", now, 0, "cancelled", null],
    [14, "Blocked", "Blocked", now, 0, null, null],
    [15, "Resolved", "Resolved", now, 0, null, null],
    [16, "Closed", "Closed", now, 0, "completed", null],
    [17, "Removed", "Removed", now, 0, null, null],
    [18, "Interrupted", "Active", now, 0, null, "interrupted-root"],
    [19, "Goal", "Active", now, 1, null, null],
    [20, "Active done", "Active", now, 0, "completed", null],
  ];
  for (const [id, title, state, approved, goal, outcome, rootTask] of states)
    insertExtra.run(id, title, state, approved, goal, outcome, rootTask, now);
  store.saveRun(
    runRow({
      runId: "run-waiting",
      itemId: "15",
      state: "waiting",
      worktreePath: join(base, "none"),
      branch: "task/15-x",
      headSha: null,
      error: "Not started: no bot can run it",
      endedAt: null,
    }),
  );

  const waitingItems = store.latestRunsOf("ops").filter((run) => run.state === "waiting");
  const expectedNeedsYou = waitingItems.length;
  assert.equal(expectedNeedsYou, 2, "run 1 and run 15 are the waiting runs");
  const after = (await serviceAt(now).overview()).find((entry) => entry.channelId === "ops");
  assert.equal(after?.needsYou, expectedNeedsYou, "overview needsYou counts tasks in the needsYou column");
  assert.equal(
    after?.agents.reduce((sum, agent) => sum + agent.needsYou, 0),
    expectedNeedsYou,
    "per-agent needsYou sums to the overview",
  );
  assert.equal(
    after?.agents.reduce((sum, agent) => sum + agent.running, 0),
    after?.running,
    "per-agent running sums to the overview",
  );
  const tasksNow = await serviceAt(now).activity("ops");
  assert.equal(tasksNow.tasks.filter((task) => task.column === "needsYou").length, expectedNeedsYou);
  assert.equal(after?.doing, "Add export");
  assert.equal(after?.needs.length, expectedNeedsYou, "needs has one row per needsYou task");
  assert.equal(
    after?.needs.find((need) => need.itemId === 15)?.reason,
    "Not started: no bot can run it",
    "a blocked need carries the reason of its run",
  );
  assert.ok(!after?.planItems.some((plan) => plan.itemId === 7), "a goal never appears in planItems");
  results.push(`needsYou: ${expectedNeedsYou} waiting run, agents sum to overview, tasks[] column agrees`);

  const everyHour = 10 * 60_000;
  const grid = [
    ...Array.from(
      { length: Math.ceil((3.5 * DAY_MS) / everyHour) },
      (_, index) => Date.parse("2027-03-12T00:00:00Z") + index * everyHour,
    ),
    ...Array.from(
      { length: Math.ceil((3.5 * DAY_MS) / everyHour) },
      (_, index) => Date.parse("2027-11-05T00:00:00Z") + index * everyHour,
    ),
  ];
  const insertCommit = db.prepare(
    "INSERT INTO project_commits(sha, channel_id, item_id, agent_id, subject, added, removed, committed_at) VALUES (?, 'ops', '1', 'builder', 'tz', 0, 0, ?)",
  );
  for (const [index, time] of grid.entries())
    insertCommit.run(`tz${index.toString(16).padStart(6, "0")}`, new Date(time).toISOString());
  const allTimes = db
    .prepare("SELECT committed_at FROM project_commits WHERE channel_id = 'ops'")
    .all()
    .map((row) => Date.parse(String(row.committed_at)));
  for (const [label, instant] of [
    ["spring forward 2027-03-14", "2027-03-14T12:00:00Z"],
    ["fall back 2027-11-07", "2027-11-07T12:30:00Z"],
  ] as const) {
    const nowMs = Date.parse(instant);
    const local = new Date(nowMs);
    const hourStart = new Date(nowMs);
    hourStart.setMinutes(0, 0, 0);
    const hourLow = hourStart.getTime() - 23 * HOUR_MS;
    const hourHigh = hourStart.getTime() + HOUR_MS;
    const dayLow = new Date(local.getFullYear(), local.getMonth(), local.getDate() - 13).getTime();
    const dayHigh = new Date(local.getFullYear(), local.getMonth(), local.getDate() + 1).getTime();
    const counted = (low: number, high: number) => allTimes.filter((time) => time >= low && time < high).length;
    const expectedHour = counted(hourLow, hourHigh);
    const expectedDay = counted(dayLow, dayHigh);
    const shaped = await serviceAt(instant).activity("ops");
    assert.equal(
      shaped.hourly.reduce((sum, count) => sum + count, 0),
      expectedHour,
      `${label}: hourly counts each commit once`,
    );
    assert.equal(
      shaped.daily.reduce((sum, count) => sum + count, 0),
      expectedDay,
      `${label}: daily counts each commit once`,
    );
    assert.equal(shaped.hourly.length, 24);
    assert.equal(shaped.daily.length, 14);
    results.push(
      `${label} (${process.env.TZ ?? "default TZ"}): hourly ${expectedHour}, daily ${expectedDay}, each commit counted once`,
    );
  }

  assert.throws(() => parseProjectReviewInput({ channelId: "ops", itemId: 1.5 }));
  assert.throws(() => parseProjectReviewInput({ channelId: "ops", itemId: 0 }));
  results.push("input: non-integer and zero item ids are refused at main");
} finally {
  db.close();
  rmSync(base, { recursive: true, force: true });
}

for (const line of results) process.stdout.write(`PASS ${line}\n`);
process.stdout.write(`cases ${results.length}, failed 0\n`);
