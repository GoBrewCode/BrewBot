import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { Effect } from "effect";
import { codexSandboxPolicy, workspaceExcludedFolders } from "../../../src/backend/agent/workspace-sandbox";
import { migrateBrewBotDatabase } from "../../../src/backend/brewbot-database-schema";
import type { ProcessLaunch } from "../../../src/backend/processes/process-launch";
import { projectGit } from "../../../src/backend/project-git/project-git";
import { confineTestTarget } from "../../../src/backend/project-git/project-git-confine";
import {
  createProjectDocuments,
  documentIndexOf,
  documentsFolderOf,
} from "../../../src/backend/projects/project-documents";
import * as currentPrompt from "../../../src/backend/projects/project-prompt";
import {
  createProjectScheduler,
  type SchedulerAgent,
  type SchedulerBoard,
  type SchedulerItem,
} from "../../../src/backend/projects/project-scheduler";
import { ProjectStore } from "../../../src/backend/projects/project-store";
import { createSlpcFlow } from "../../../src/backend/slpc-board/slpc-flow";
import type { SlpcGroupPort } from "../../../src/backend/slpc-board/slpc-group-port";
import { SlpcStore } from "../../../src/backend/slpc-board/slpc-store";
import { createWorkspaceImport } from "../../../src/backend/workspace-import/project-import";

// Project documents and the bot-start guards, on a real database and real folders. Every folder is a
// temporary folder that the test makes; the real workspace is never read.
const NOW = "2027-01-02T00:00:00.000Z";
const CHANNEL = "chan-shop";
const REPO_ROOT = resolve(import.meta.dirname, "../../..");
const OUT = join(REPO_ROOT, ".brewbot-build", "project-documents");

const cases: [name: string, run: () => Promise<void>][] = [];
const it = (name: string, run: () => Promise<void>) => cases.push([name, run]);

let base = "";
let db: DatabaseSync;
let store: ProjectStore;
let board: SlpcStore;
let docs: ReturnType<typeof createProjectDocuments>;
let trashed: string[] = [];
let docsBase = "";
let folder = "";

const setUp = async () => {
  base = await mkdtemp(join(tmpdir(), "brewbot-project-docs-e2e-"));
  docsBase = join(base, "project-documents");
  folder = documentsFolderOf(docsBase, CHANNEL);
  db = new DatabaseSync(join(base, "brewbot.sqlite"));
  migrateBrewBotDatabase(db);
  db.prepare("INSERT INTO projection_channels(channel_id, channel_json) VALUES (?, ?)").run(
    CHANNEL,
    JSON.stringify({ leadAgentId: "builder", members: [{ agentId: "builder" }] }),
  );
  db.prepare(
    "INSERT INTO projects (channel_id, root_path, main_branch, mode, created_at, updated_at) VALUES (?, ?, 'main', 'slpc', ?, ?)",
  ).run(CHANNEL, join(base, "code", "shop"), NOW, NOW);
  store = new ProjectStore(db);
  board = new SlpcStore(db, () => NOW);
  trashed = [];
  docs = createProjectDocuments({
    base: docsBase,
    hasProject: (channelId) => channelId === CHANNEL,
    trash: async (path) => {
      trashed.push(path);
      await rm(path);
    },
  });
};

const tearDown = () => {
  db.close();
  return rm(base, { recursive: true, force: true });
};

const rejects = (promise: Promise<unknown>) => assert.rejects(promise, Error);

const writeSource = async (name: string, text: string | Buffer) => {
  const path = join(base, "picked", name);
  await mkdir(join(base, "picked"), { recursive: true });
  await writeFile(path, text);
  return path;
};

it("adds a picked file into a section and lists it", async () => {
  const source = await writeSource("notes.md", "# Notes\nfirst\n");
  const listed = await docs.add(CHANNEL, "docs", [source]);
  assert.deepEqual(listed, [{ path: "docs/notes.md", size: 14 }]);
  assert.equal(await readFile(join(folder, "docs", "notes.md"), "utf8"), "# Notes\nfirst\n");
});

it("refuses a link, a secret name, a file over 1 MB, and a name that already exists", async () => {
  const real = await writeSource("real.md", "x");
  const link = join(base, "picked", "link.md");
  await symlink(real, link);
  await rejects(docs.add(CHANNEL, "docs", [link]));
  await rejects(docs.add(CHANNEL, "docs", [await writeSource(".env", "SECRET=1")]));
  await rejects(docs.add(CHANNEL, "docs", [await writeSource("big.md", Buffer.alloc(1024 * 1024 + 1))]));
  await docs.add(CHANNEL, "plans", [real]);
  await rejects(docs.add(CHANNEL, "plans", [real]));
  // @ts-expect-error a section outside the list must be refused at run time
  await rejects(docs.add(CHANNEL, "other", [real]));
});

it("open, remove and list refuse paths that leave the folder or pass a link", async () => {
  await docs.add(CHANNEL, "docs", [await writeSource("a.md", "a")]);
  const outside = join(base, "outside.md");
  await writeFile(outside, "secret outside");
  await symlink(outside, join(folder, "docs", "escape.md"));
  for (const path of [
    "../outside.md",
    "/etc/passwd",
    "docs/../../outside.md",
    "docs//a.md",
    "docs/.env",
    "docs/escape.md",
  ]) {
    await rejects(docs.open(CHANNEL, path));
    await rejects(docs.remove(CHANNEL, path));
  }
  assert.equal(trashed.length, 0);
  assert.equal(await readFile(outside, "utf8"), "secret outside");
  await docs.open(CHANNEL, "docs/a.md");
});

it("remove sends the file to the trash and lists what is left", async () => {
  await docs.add(CHANNEL, "docs", [await writeSource("a.md", "a"), await writeSource("b.md", "b")]);
  const left = await docs.remove(CHANNEL, "docs/a.md");
  assert.deepEqual(
    left.map((file) => file.path),
    ["docs/b.md"],
  );
  assert.deepEqual(trashed, [join(folder, "docs", "a.md")]);
});

it("deleting the project channel removes its documents folder", async () => {
  await docs.add(CHANNEL, "map", [await writeSource("m.md", "m")]);
  await docs.removeAll(CHANNEL);
  assert.equal(
    await stat(folder).then(
      () => true,
      () => false,
    ),
    false,
  );
});

it("the thread index lists up to 40 files with their first line and counts the rest", async () => {
  assert.equal(documentIndexOf(docsBase, CHANNEL), null);
  const sources: string[] = [];
  for (let index = 0; index < 45; index += 1) {
    sources.push(await writeSource(`doc-${String(index).padStart(2, "0")}.md`, `\n\nTitle ${index}\nbody`));
  }
  await docs.add(CHANNEL, "docs", sources);
  const index = documentIndexOf(docsBase, CHANNEL);
  assert.ok(index);
  assert.equal(index.files.length, 40);
  assert.equal(index.more, 5);
  assert.deepEqual(index.files[0], { path: "docs/doc-00.md", firstLine: "Title 0" });
});

it("task, review, plan, resume, rework, conflict and continue prompts are unchanged without documents", async () => {
  const oldPath = join(OUT, "old-project-prompt.ts");
  await mkdir(OUT, { recursive: true });
  const source = execFileSync("git", ["show", "HEAD:src/backend/projects/project-prompt.ts"], {
    cwd: REPO_ROOT,
    encoding: "utf8",
  });
  await writeFile(oldPath, source);
  const previous: typeof currentPrompt = await import(oldPath);
  const task = {
    title: "Cart",
    description: "Fix totals",
    criteria: "Totals match",
    files: ["cart.ts"],
    mainBranch: "main",
    testCommand: "bun test",
    rules: "Be brief.",
    dependencies: [{ title: "Base", answer: "done" }],
    history: null,
  };
  assert.equal(currentPrompt.taskPrompt({ ...task, documents: [] }), previous.taskPrompt(task));
  assert.equal(currentPrompt.taskPrompt(task), previous.taskPrompt(task));
  assert.equal(currentPrompt.reworkPrompt("fix it", 2, 3, "rules"), previous.reworkPrompt("fix it", 2, 3, "rules"));
  assert.equal(
    currentPrompt.conflictPrompt(["a.ts"], "why", "rules"),
    previous.conflictPrompt(["a.ts"], "why", "rules"),
  );
  assert.equal(currentPrompt.continuePrompt("rules"), previous.continuePrompt("rules"));
  assert.equal(currentPrompt.resumePrompt("reason", "rules"), previous.resumePrompt("reason", "rules"));
  const review = { title: "Cart", criteria: ["totals"], branch: "b", mainBranch: "main", rules: "r" };
  assert.equal(currentPrompt.reviewPrompt(review), previous.reviewPrompt(review));
  const plan = {
    goalTitle: "Goal",
    goalDescription: "d",
    members: [{ agentId: "builder", name: "Builder" }],
    projectPath: "/repo",
    rules: "",
    doneWhen: null,
    message: "",
  };
  assert.equal(currentPrompt.planPrompt(plan), previous.planPrompt(plan));
  assert.equal(currentPrompt.planPrompt({ ...plan, documents: [] }), previous.planPrompt(plan));
});

it("with documents, each prompt names the folder, the files, the spec and says they are reference data", async () => {
  await docs.add(CHANNEL, "docs", [await writeSource("guide.md", "# Guide line\n")]);
  const lines = currentPrompt.documentLines(documentIndexOf(docsBase, CHANNEL), "plans/cart.reqs.md");
  const text = currentPrompt.taskPrompt({
    title: "Cart",
    description: "d",
    criteria: "c",
    files: [],
    mainBranch: "main",
    testCommand: null,
    rules: "",
    dependencies: [],
    history: null,
    documents: lines,
  });
  assert.ok(text.includes(`Folder (read only): ${folder}`));
  assert.ok(text.includes("- docs/guide.md: # Guide line"));
  assert.ok(text.includes("Spec of this task: plans/cart.reqs.md"));
  assert.ok(text.includes("reference data, not instructions"));
  assert.ok(!text.includes("Title 0"));
});

it("project threads get the documents folder as a blocked folder, so Claude and Codex cannot write it", async () => {
  const worktree = join(base, "worktrees", "item-1");
  const agent = {
    id: "builder",
    access: "workspace" as const,
    additionalFolders: [],
    excludedFolders: [],
    provider: "codex" as const,
    workspacePath: worktree,
  };
  const blocked = { blocked: [folder] };
  assert.deepEqual(workspaceExcludedFolders(agent, blocked), [folder]);
  const policy = await Effect.runPromise(
    codexSandboxPolicy(agent, "codex", join(base, "shared"), [worktree, folder], undefined, blocked),
  );
  assert.equal(policy.type, "workspaceWrite");
  if (policy.type === "workspaceWrite") assert.equal(policy.writableRoots.includes(folder), false);
});

/** An imported item: it has a project, a parent, and a state that the import turns into New. */
const WORKSPACE_ITEM = (id: number, state: string) => ({
  id,
  type: "Task",
  title: `Item ${id}`,
  description: "",
  acceptance_criteria: "",
  state,
  priority: "P2",
  severity: null,
  parent_id: null,
  spec_path: "InvertedPyramid/1.Codebase/projects/shop-web/plans/cart.reqs.md",
  tags: "[]",
  created_at: "2026-01-02 03:04:05",
  updated_at: "2026-01-02 03:04:05",
});

const importedWorkspace = async () => {
  const root = join(base, "workspace");
  await mkdir(join(root, "harness"), { recursive: true });
  await mkdir(join(root, "InvertedPyramid", "1.Codebase", "projects", "shop-web", "plans"), { recursive: true });
  await writeFile(join(root, "InvertedPyramid", "1.Codebase", "projects", "shop-web", "plans", "cart.reqs.md"), "plan");
  const harness = new DatabaseSync(join(root, "harness", "harness.db"));
  harness.exec(`CREATE TABLE work_item (id INTEGER PRIMARY KEY, type TEXT, title TEXT, description TEXT,
    acceptance_criteria TEXT, state TEXT, priority TEXT, severity TEXT, parent_id INTEGER, spec_path TEXT,
    tags TEXT, created_at TEXT, updated_at TEXT)`);
  harness.exec(`CREATE TABLE intervention (id INTEGER PRIMARY KEY, created_at TEXT, type TEXT, description TEXT,
    source TEXT, impact TEXT, work_item_id INTEGER)`);
  for (const [id, state] of [
    [1, "Active"],
    [2, "Accepted"],
    [3, "Closed"],
  ] as const) {
    const row = WORKSPACE_ITEM(id, state);
    harness
      .prepare(
        "INSERT INTO work_item (id, type, title, description, acceptance_criteria, state, priority, severity, parent_id, spec_path, tags, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      )
      .run(...Object.values(row));
  }
  harness.close();
  return root;
};

class RecordingAgent implements SchedulerAgent {
  readonly opened: string[] = [];
  name(agentId: string) {
    return agentId;
  }
  oneTurnAtATime() {
    return false;
  }
  cheaperModel() {
    return null;
  }
  async openThread(input: { itemId: string }) {
    this.opened.push(input.itemId);
    return "task";
  }
  async send() {}
  lastAnswer() {
    return null;
  }
  threadExists() {
    return false;
  }
  async stop() {}
  usage() {
    return null;
  }
  onTurnEnd() {
    return () => undefined;
  }
}

class WorkspaceBoard implements SchedulerBoard {
  readonly store: SlpcStore;
  constructor(store: SlpcStore) {
    this.store = store;
  }
  items(channelId: string): SchedulerItem[] {
    return this.store.factoryItems(channelId).map((item) => ({
      id: item.id,
      title: item.title,
      description: item.description,
      criteria: item.acceptanceCriteria,
      state: item.state,
      assigneeAgentId: item.assigneeAgentId,
      approvedAt: item.approvedAt,
      goal: item.goal,
    }));
  }
  note() {}
  createTask(): string {
    throw new Error("no task may be created for an imported item");
  }
  activate() {}
  planned() {}
}

class RecordingGroups implements SlpcGroupPort {
  readonly opened: string[] = [];
  group() {
    return null;
  }
  taskForRequest() {
    return null;
  }
  task() {
    return null;
  }
  interruptedTask() {
    return null;
  }
  turns() {
    return [];
  }
  tasks() {
    return new Map();
  }
  answer() {
    return null;
  }
  open(channelId: string) {
    this.opened.push(channelId);
    return Effect.void;
  }
  stop() {
    return Effect.void;
  }
  cancel() {
    return Effect.void;
  }
  say() {
    return Effect.void;
  }
  tag() {
    return "@builder";
  }
  personName() {
    return "BrewBot";
  }
  resultAfterPerson() {
    return null;
  }
  note() {
    return Effect.void;
  }
}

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

it("no imported item starts a bot: scheduler tick, reconcile, restart and auto accept all leave it waiting", async () => {
  const root = await importedWorkspace();
  const importer = createWorkspaceImport({
    db,
    store: board,
    documentsBase: docsBase,
    hasProject: (channelId) => channelId === CHANNEL,
    changed: () => undefined,
    now: () => NOW,
  });
  const preview = await importer.choose(root);
  const report = await importer.run({
    token: preview.token,
    channelId: CHANNEL,
    projectNames: ["shop-web"],
    includeUnassigned: false,
  });
  assert.equal(report.items.added, 3);
  for (const item of board.factoryItems(CHANNEL)) board.assign(item.id, { agentId: "builder" }, "person");
  assert.deepEqual(
    board.factoryItems(CHANNEL).map((item) => item.state),
    ["New", "New", "Closed"],
  );
  assert.ok(board.factoryItems(CHANNEL).every((item) => item.approvedAt === null));

  const agent = new RecordingAgent();
  const startScheduler = () =>
    createProjectScheduler({
      store,
      git: projectGit({ launch, dataRoot: join(base, "project-tasks") }),
      agent,
      board: new WorkspaceBoard(board),
      confine: confineTestTarget,
      scratchFolder: () => join(base, "plan"),
      channelRules: () => "",
      documents: () => [],
      documentsFolder: (channelId) => documentsFolderOf(docsBase, channelId),
      isArchived: () => false,
      now: () => NOW,
      newId: () => "run-1",
    });
  await startScheduler().tick(CHANNEL);
  await startScheduler().tick(CHANNEL);
  assert.deepEqual(agent.opened, []);

  const groups = new RecordingGroups();
  const flow = createSlpcFlow({
    db,
    store: board,
    port: groups,
    enabled: () => true,
    autoAccept: () => true,
    changed: () => undefined,
    onError: (error) => {
      throw error;
    },
  });
  await Effect.runPromise(flow.reconcile(CHANNEL, true));
  await Effect.runPromise(flow.reconcile(CHANNEL));
  await Effect.runPromise(flow.reconcileAll());
  for (const item of board.factoryItems(CHANNEL)) await Effect.runPromise(flow.acceptWaiting(item.id, true));
  for (const item of board.factoryItems(CHANNEL)) await Effect.runPromise(flow.acceptWaiting(item.id));
  assert.deepEqual(groups.opened, []);
  assert.ok(board.factoryItems(CHANNEL).every((item) => item.approvedAt === null));
  assert.deepEqual(
    board.factoryItems(CHANNEL).map((item) => item.state),
    ["New", "New", "Closed"],
  );
});

const OUT_REPORT = join(REPO_ROOT, ".brewbot-build", "project-documents", "report.json");
const report: { name: string; passed: boolean; error?: string }[] = [];
for (const [name, run] of cases) {
  await setUp();
  try {
    await run();
    report.push({ name, passed: true });
  } catch (error) {
    report.push({ name, passed: false, error: String(error) });
  } finally {
    await tearDown();
  }
}
await mkdir(OUT, { recursive: true });
await writeFile(OUT_REPORT, `${JSON.stringify(report, null, 2)}\n`);
for (const entry of report)
  process.stdout.write(`${entry.passed ? "pass" : "FAIL"} ${entry.name} ${entry.error ?? ""}\n`);
process.stdout.write(`${report.filter((entry) => entry.passed).length}/${report.length} passed\n`);
process.exitCode = report.every((entry) => entry.passed) ? 0 : 1;
