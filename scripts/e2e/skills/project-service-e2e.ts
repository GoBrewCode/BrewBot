import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { sourceText } from "@brewbot/i18n/source";
import { migrateBrewBotDatabase } from "../../../src/backend/brewbot-database-schema";
import type { ProcessLaunch } from "../../../src/backend/processes/process-launch";
import { projectGit } from "../../../src/backend/project-git/project-git";
import { createProjectApproval } from "../../../src/backend/projects/project-approval";
import { isBranchNameSyntaxValid } from "../../../src/backend/projects/project-branch";
import { projectReviewGit } from "../../../src/backend/projects/project-review";
import { createProjectService, type ProjectChannelPort } from "../../../src/backend/projects/project-service";
import { type ProjectRunRow, ProjectStore } from "../../../src/backend/projects/project-store";
import { projectGitInspector } from "../../../src/main/projects/project-git-inspector";

// Drives the real project service with real git folders and a real database. The channel port is the
// only stub: it stands in for the channel service, which is not under test here.
const base = realpathSync(mkdtempSync(join(tmpdir(), "project-service-e2e-")));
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
const env = { ...process.env, GIT_TERMINAL_PROMPT: "0", GIT_OPTIONAL_LOCKS: "0" };
function git(cwd: string, args: readonly string[]): string {
  return execFileSync("git", ["-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", ...args], {
    cwd,
    env,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

const db = new DatabaseSync(join(base, "brewbot.sqlite"));
migrateBrewBotDatabase(db);
const now = "2027-01-01T00:00:00.000Z";
const store = new ProjectStore(db);
const core = projectGit({ launch, dataRoot: join(base, "data") });
const inspector = projectGitInspector(core);

const channels = new Map<string, { name: string; archived: boolean; folders: string[] }>();
const cleared: string[] = [];
const gate: { failing: string | null } = { failing: null };
const port: ProjectChannelPort = {
  exists: (id) => channels.has(id),
  channel: (id) => channels.get(id) ?? null,
  folders: (id) => channels.get(id)?.folders ?? [],
  setFolders: async (id, folders) => {
    const channel = channels.get(id);
    if (channel) channel.folders = [...folders];
  },
  create: async (id, input) => {
    db.prepare("INSERT INTO projection_channels(channel_id, channel_json) VALUES (?, '{}')").run(id);
    channels.set(id, { name: input.name, archived: false, folders: [] });
  },
  archive: async (id) => {
    const channel = channels.get(id);
    if (channel) channel.archived = true;
  },
  restore: async (id) => {
    const channel = channels.get(id);
    if (channel) channel.archived = false;
  },
  remove: async (id) => {
    db.prepare("DELETE FROM projection_channels WHERE channel_id = ?").run(id);
    channels.delete(id);
  },
  clearInstructions: async (id) => {
    cleared.push(id);
  },
};

let nextChannel = 0;
const protectedPaths = new Set<string>();
const approval = createProjectApproval({
  database: db,
  store,
  git: core,
  bot: { tick: async () => undefined, resume: async () => undefined },
  rules: { instructions: () => "", save: async () => undefined },
  changed: () => undefined,
  now: () => now,
});
const service = createProjectService({
  store: new Proxy(store, {
    get: (target, key) => {
      if (key === gate.failing) {
        return () => {
          throw new Error("disk full");
        };
      }
      if (!hasKey(target, key)) return undefined;
      const value = target[key];
      return typeof value === "function" ? value.bind(target) : value;
    },
  }),
  approval,
  tasks: { stopTask: async () => undefined, resumeTask: async () => undefined, replan: async () => undefined },
  git: inspector,
  reviewGit: projectReviewGit(core),
  channels: port,
  realFolder: async (path) => realpathSync(path),
  isDirectory: async (path) => existsSync(path),
  protectedFolder: async (path) => protectedPaths.has(path),
  homeFolder: join(base, "home"),
  now: () => now,
  newChannelId: () => `channel-${++nextChannel}`,
});

function repo(name: string, commit = true): string {
  const path = join(base, name);
  mkdirSync(path, { recursive: true });
  git(path, ["init", "-q", "-b", "main"]);
  if (commit) {
    writeFileSync(join(path, "README.md"), `${name}\n`);
    git(path, ["add", "-A"]);
    git(path, ["commit", "-q", "-m", "start"]);
  }
  return path;
}

const create = (token: string, overrides: Partial<Parameters<typeof service.create>[0]> = {}) => ({
  token,
  name: "Shop",
  mainBranch: "main",
  mode: "simple" as const,
  memberAgentIds: ["chief", "builder"],
  leadAgentId: "builder",
  useRepoRoot: false,
  ...overrides,
});

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function hasKey<T extends object, K extends PropertyKey>(target: T, key: K): key is K & keyof T {
  return key in target;
}

async function rejects(work: Promise<unknown>, pattern: RegExp): Promise<void> {
  await assert.rejects(work, (error: unknown) => error instanceof Error && pattern.test(error.message));
}

const results: string[] = [];
async function scenario(name: string, check: () => Promise<void>): Promise<void> {
  await check();
  results.push(`PASS ${name}`);
}

await scenario("a git folder becomes one channel and one project row", async () => {
  const folder = repo("shop");
  const choice = await service.prepareFolder(folder);
  const project = await service.create(create(choice.token));
  assert.equal(project.rootPath, realpathSync(folder));
  assert.equal(channels.get(project.channelId)?.folders[0], realpathSync(folder));
  assert.equal(store.list().filter((row) => row.channelId === project.channelId).length, 1);
});

await scenario("a folder that is not git is refused until git init runs", async () => {
  const plain = join(base, "plain");
  mkdirSync(plain, { recursive: true });
  const choice = await service.prepareFolder(plain);
  assert.equal(choice.git.kind, "notGit");
  await rejects(service.create(create(choice.token)), /not a Git repository/);
  const initialized = await service.initFolder(choice.token);
  assert.equal(initialized.git.kind, "git");
  const project = await service.create(create(choice.token));
  assert.equal(project.rootPath, realpathSync(plain));
});

await scenario("a subfolder needs the repo root: refused by default, used when the person says so", async () => {
  const root = repo("mono");
  const sub = join(root, "apps", "web");
  mkdirSync(sub, { recursive: true });
  const choice = await service.prepareFolder(sub);
  await rejects(service.create(create(choice.token)), /inside a Git repository/);
  const project = await service.create(create((await service.prepareFolder(sub)).token, { useRepoRoot: true }));
  assert.equal(project.rootPath, realpathSync(root));
});

await scenario("adding the same folder twice returns the existing project", async () => {
  const folder = repo("twice");
  const first = await service.create(create((await service.prepareFolder(folder)).token));
  const second = await service.create(create((await service.prepareFolder(folder)).token));
  assert.equal(second.channelId, first.channelId);
  assert.equal(store.list().filter((row) => row.rootPath === realpathSync(folder)).length, 1);
});

await scenario("a protected folder is refused before git init", async () => {
  const plain = join(base, "protected-plain");
  mkdirSync(plain, { recursive: true });
  protectedPaths.add(realpathSync(plain));
  try {
    await rejects(service.prepareFolder(plain), new RegExp(escapeRegExp(sourceText("error.projects.protectedFolder"))));
    assert.equal(existsSync(join(plain, ".git")), false, "git init ran in a protected folder");
  } finally {
    protectedPaths.delete(realpathSync(plain));
  }
});

await scenario("the home folder is refused", async () => {
  const home = repo("home");
  await rejects(service.prepareFolder(home), new RegExp(escapeRegExp(sourceText("error.projects.protectedFolder"))));
  assert.equal(store.byRoot(realpathSync(home)), null);
});

await scenario("a failed project save leaves no channel and no project row", async () => {
  const folder = repo("half");
  const token = (await service.prepareFolder(folder)).token;
  const before = channels.size;
  gate.failing = "insert";
  try {
    await rejects(service.create(create(token)), /disk full/);
  } finally {
    gate.failing = null;
  }
  assert.equal(channels.size, before, "the channel created for the project is removed");
  assert.equal(store.byRoot(realpathSync(folder)), null);
});

await scenario("a used token is refused", async () => {
  const folder = repo("token");
  const token = (await service.prepareFolder(folder)).token;
  await service.create(create(token));
  await rejects(service.create(create(token, { name: "Other" })), /expired/);
});

await scenario("thread limits outside 1 to 64 are refused; inside they are saved", async () => {
  const folder = repo("limits");
  const project = await service.create(create((await service.prepareFolder(folder)).token));
  const saved = await service.update({ channelId: project.channelId, threadLimit: 12 });
  assert.equal(saved.threadLimit, 12);
  await rejects(service.update({ channelId: project.channelId, threadLimit: 65 }), /from 1 to 64/);
  await rejects(service.update({ channelId: project.channelId, threadLimit: 0 }), /from 1 to 64/);
});

await scenario("a folder that belongs to another project is refused when attached", async () => {
  const shared = repo("shared");
  const owner = await service.create(create((await service.prepareFolder(shared)).token));
  const other = { channelId: "other", name: "Other", archived: false, folders: [] satisfies string[] };
  channels.set("other", other);
  db.prepare("INSERT INTO projection_channels(channel_id, channel_json) VALUES ('other', '{}')").run();
  await rejects(
    service.attachFolder({
      token: (await service.prepareFolder(shared)).token,
      channelId: "other",
      mainBranch: "main",
      mode: "simple",
      useRepoRoot: false,
      keepInstructions: true,
    }),
    /already belongs to another project/,
  );
  assert.equal(store.byRoot(realpathSync(shared))?.channelId, owner.channelId);
});

await scenario("an archived channel refuses an attach; clearing instructions only when Keep is off", async () => {
  channels.set("arch", { name: "Arch", archived: true, folders: [] });
  db.prepare("INSERT INTO projection_channels(channel_id, channel_json) VALUES ('arch', '{}')").run();
  const folder = repo("arch-folder");
  await rejects(
    service.attachFolder({
      token: (await service.prepareFolder(folder)).token,
      channelId: "arch",
      mainBranch: "main",
      mode: "simple",
      useRepoRoot: false,
      keepInstructions: true,
    }),
    /archived/,
  );
  channels.set("keep", { name: "Keep", archived: false, folders: [] });
  db.prepare("INSERT INTO projection_channels(channel_id, channel_json) VALUES ('keep', '{}')").run();
  const kept = repo("keep-folder");
  await service.attachFolder({
    token: (await service.prepareFolder(kept)).token,
    channelId: "keep",
    mainBranch: "main",
    mode: "simple",
    useRepoRoot: false,
    keepInstructions: true,
  });
  assert.equal(cleared.includes("keep"), false, "Keep them as rules leaves the instructions alone");
  channels.set("drop", { name: "Drop", archived: false, folders: [] });
  db.prepare("INSERT INTO projection_channels(channel_id, channel_json) VALUES ('drop', '{}')").run();
  await service.attachFolder({
    token: (await service.prepareFolder(repo("drop-folder"))).token,
    channelId: "drop",
    mainBranch: "main",
    mode: "simple",
    useRepoRoot: false,
    keepInstructions: false,
  });
  assert.deepEqual(
    cleared.filter((id) => id === "drop"),
    ["drop"],
    "unchecking Keep clears the instructions",
  );
});

await scenario("a branch name git refuses is not accepted", async () => {
  const folder = repo("bad-branch");
  await rejects(
    service.create(create((await service.prepareFolder(folder)).token, { mainBranch: "a..b" })),
    /not valid/,
  );
});

await scenario("branch names: git-valid names are accepted, names git refuses are not", async () => {
  for (const name of ["main", "release/1.2", "feature_x-9"]) assert.equal(isBranchNameSyntaxValid(name), true, name);
  for (const name of [
    "",
    "-main",
    "a b",
    "a\tb",
    "a..b",
    "~x",
    "^x",
    "a:b",
    "a?b",
    "a*b",
    "a[b",
    "a\\b",
    "a@{b",
    "main/",
    "main.",
    "main.lock",
    "a//b",
    "@",
    "/main",
  ])
    assert.equal(isBranchNameSyntaxValid(name), false, JSON.stringify(name));
});

await scenario("a branch that does not exist is refused when the repository has commits", async () => {
  const folder = repo("ghost-branch");
  await rejects(
    service.create(create((await service.prepareFolder(folder)).token, { mainBranch: "ghost" })),
    /does not exist/,
  );
});

await scenario("any valid branch name is accepted in a repository without commits", async () => {
  const folder = repo("empty-repo", false);
  const project = await service.create(create((await service.prepareFolder(folder)).token, { mainBranch: "ghost" }));
  assert.equal(project.mainBranch, "ghost");
});

await scenario("a bare repository and a worktree of one are refused", async () => {
  const bare = join(base, "bare.git");
  git(base, ["init", "--bare", "-b", "main", bare]);
  await rejects(service.create(create((await service.prepareFolder(bare)).token)), /bare repository/);
  const seed = repo("seed-bare");
  git(seed, ["push", bare, "main"]);
  const wt = join(base, "from-bare");
  git(bare, ["worktree", "add", wt, "main"]);
  await rejects(service.create(create((await service.prepareFolder(wt)).token)), /bare repository/);
});

await scenario("a missing folder is rebound to a new folder and keeps its settings", async () => {
  const old = repo("old-folder");
  const project = await service.create(create((await service.prepareFolder(old)).token));
  await service.update({ channelId: project.channelId, threadLimit: 9 });
  rmSync(old, { recursive: true, force: true });
  const next = repo("next-folder");
  const moved = await service.attachFolder({
    token: (await service.prepareFolder(next)).token,
    channelId: project.channelId,
    mainBranch: "main",
    mode: "simple",
    useRepoRoot: false,
    keepInstructions: true,
  });
  assert.equal(moved.rootPath, realpathSync(next));
  assert.equal(moved.threadLimit, 9);
  assert.equal(store.list().filter((row) => row.channelId === project.channelId).length, 1);
});

await scenario("a project whose folder still exists cannot be rebound", async () => {
  const live = repo("live-folder");
  const project = await service.create(create((await service.prepareFolder(live)).token));
  await rejects(
    service.attachFolder({
      token: (await service.prepareFolder(repo("elsewhere"))).token,
      channelId: project.channelId,
      mainBranch: "main",
      mode: "simple",
      useRepoRoot: false,
      keepInstructions: true,
    }),
    /This channel already has a project\./,
  );
  assert.equal(store.get(project.channelId)?.rootPath, realpathSync(live));
});

await scenario("unassigned Harness work is listed, and attaching a folder keeps its tasks unapproved", async () => {
  channels.set("ops", { name: "Ops", archived: false, folders: [] });
  db.prepare("INSERT INTO projection_channels(channel_id, channel_json) VALUES ('ops', '{}')").run();
  for (const id of [1, 2, 3]) {
    db.prepare(
      `INSERT INTO slpc_work_items(id, type, title, state, channel_id, approved_at, goal, acceptance_criteria, created_at, updated_at)
       VALUES (?, 'Task', ?, 'Active', 'ops', ?, 0, 'Works', ?, ?)`,
    ).run(id, `Task ${id}`, now, now, now);
  }
  assert.deepEqual(await service.unassignedWork(), [{ channelId: "ops", name: "Ops", taskCount: 3 }]);
  await service.attachFolder({
    token: (await service.prepareFolder(repo("ops-folder"))).token,
    channelId: "ops",
    mainBranch: "main",
    mode: "slpc",
    useRepoRoot: false,
    keepInstructions: true,
  });
  assert.deepEqual(await service.unassignedWork(), []);
  const approved = db
    .prepare("SELECT COUNT(*) AS total FROM slpc_work_items WHERE channel_id = 'ops' AND approved_at IS NOT NULL")
    .get();
  assert.equal(String(approved?.total), "0", "no task is approved by the attach");
});

await scenario("a failed attach save puts the channel folders back as they were", async () => {
  const first = await service.create(create((await service.prepareFolder(repo("attach-old"))).token));
  const before = channels.get(first.channelId)?.folders.slice() ?? [];
  const next = repo("attach-new");
  const oldRoot = realpathSync(join(base, "attach-old"));
  rmSync(join(base, "attach-old"), { recursive: true, force: true });
  gate.failing = "update";
  try {
    await rejects(
      service.attachFolder({
        token: (await service.prepareFolder(next)).token,
        channelId: first.channelId,
        mainBranch: "main",
        mode: "simple",
        useRepoRoot: false,
        keepInstructions: true,
      }),
      /disk full/,
    );
  } finally {
    gate.failing = null;
  }
  assert.deepEqual(channels.get(first.channelId)?.folders, before, "the channel folders are put back");
  assert.equal(store.get(first.channelId)?.rootPath, oldRoot);
});

await scenario("an archived project is hidden, and adding its folder again restores it with its settings", async () => {
  const folder = repo("archived-folder");
  const first = await service.create(create((await service.prepareFolder(folder)).token));
  await service.update({ channelId: first.channelId, threadLimit: 9 });
  await service.archive(first.channelId);
  assert.equal(
    (await service.list()).some((project) => project.channelId === first.channelId),
    false,
    "archived hidden",
  );
  const again = await service.create(create((await service.prepareFolder(folder)).token));
  assert.equal(again.channelId, first.channelId);
  assert.equal(again.threadLimit, 9, "the old settings come back");
  assert.equal(channels.get(first.channelId)?.archived, false);
});

await scenario(
  "project runs: one open run per item, paging, and commits recorded once and kept after the run row goes",
  async () => {
    const runChannel = "store-ops";
    db.prepare("INSERT INTO projection_channels(channel_id, channel_json) VALUES (?, '{}')").run(runChannel);
    store.insert({
      channelId: runChannel,
      rootPath: join(base, "store-ops"),
      mainBranch: "main",
      mode: "simple",
      testCommand: null,
      doneWhen: null,
      threadLimit: 4,
      models: { light: null, medium: null, heavy: null },
      createdAt: now,
      updatedAt: now,
    });
    const runOf = (overrides: Partial<ProjectRunRow>): ProjectRunRow => ({
      runId: "run-1",
      channelId: runChannel,
      itemId: "item-1",
      agentId: "builder",
      threadTaskId: null,
      round: 1,
      difficulty: "light" as const,
      worktreePath: join(base, "task-1"),
      branch: "task/1-a",
      baseSha: "abcd1234",
      headSha: null,
      state: "opening" as const,
      error: null,
      landedSha: null,
      added: 0,
      removed: 0,
      startedAt: "2027-01-01T01:00:00.000Z",
      endedAt: null,
      ...overrides,
    });
    store.saveRun(runOf({}));
    store.updateRun(runOf({ state: "running", threadTaskId: "thread-9", baseSha: "ffff0000", headSha: "1234abcd" }));
    const filled = store.runsPage(runChannel, 10, 0)[0];
    assert.equal(filled?.threadTaskId, "thread-9", "an opening run gets its thread task");
    assert.equal(filled?.baseSha, "ffff0000", "an opening run gets its base commit");
    assert.throws(() => store.saveRun(runOf({ runId: "run-2", state: "review" })), "one open run per item");
    store.updateRun(runOf({ state: "landed", endedAt: "2027-01-01T02:00:00.000Z" }));
    store.saveRun(runOf({ runId: "run-3", state: "running", startedAt: "2027-01-01T03:00:00.000Z" }));
    assert.deepEqual(
      store.runsPage(runChannel, 10, 0).map((item) => item.runId),
      ["run-3", "run-1"],
    );
    store.saveRun(
      runOf({
        runId: "page-a",
        itemId: "item-2",
        state: "landed",
        startedAt: "2027-01-01T04:00:00.000Z",
        endedAt: "2027-01-01T04:30:00.000Z",
      }),
    );
    assert.deepEqual(
      store.runsPage(runChannel, 1, 0).map((item) => item.runId),
      ["page-a"],
    );
    const commit = {
      sha: "abcdef12",
      channelId: runChannel,
      runId: null,
      itemId: "item-1",
      agentId: "builder",
      subject: "Add the list",
      added: 3,
      removed: 1,
      committedAt: "2027-01-01T03:00:00.000Z",
    };
    store.recordCommits([commit]);
    store.recordCommits([commit, { ...commit, sha: "beef0001", subject: "Second" }]);
    const rows = store.commitsPage(runChannel, 10, 0);
    assert.deepEqual(
      rows.map((item) => item.sha),
      ["abcdef12", "beef0001"],
      "a commit is recorded once",
    );
    store.saveRun(runOf({ runId: "gone", itemId: "item-3", state: "landed", endedAt: "2027-01-01T05:00:00.000Z" }));
    store.recordCommits([{ ...commit, sha: "cafe0002", runId: "gone", itemId: "item-3" }]);
    db.prepare("DELETE FROM project_runs WHERE run_id = 'gone'").run();
    assert.ok(
      store.commitsPage(runChannel, 10, 0).some((item) => item.sha === "cafe0002" && item.runId === null),
      "commits outlive the run row",
    );
  },
);

db.close();
rmSync(base, { recursive: true, force: true });
process.stdout.write(`${results.join("\n")}\n${results.length} scenarios passed\n`);
