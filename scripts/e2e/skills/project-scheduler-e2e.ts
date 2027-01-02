import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { isAbsolute, join, relative } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { sourceText } from "@brewbot/i18n/source";
import { Effect } from "effect";
import { migrateBrewBotDatabase } from "../../../src/backend/brewbot-database-schema";
import type { ProcessLaunch } from "../../../src/backend/processes/process-launch";
import type { ProjectGit } from "../../../src/backend/project-git/project-git";
import { projectGit } from "../../../src/backend/project-git/project-git";
import { confineTestTarget } from "../../../src/backend/project-git/project-git-confine";
import { projectGitError } from "../../../src/backend/project-git/project-git-errors";
import { projectLoad } from "../../../src/backend/projects/project-activity";
import { createProjectApproval } from "../../../src/backend/projects/project-approval";
import type { PlannedTask } from "../../../src/backend/projects/project-plan";
import { parsePlan } from "../../../src/backend/projects/project-plan";
import {
  conflictPrompt,
  continuePrompt,
  planPrompt,
  resumePrompt,
  reviewPrompt,
  reworkPrompt,
} from "../../../src/backend/projects/project-prompt";
import { conflictFilesOf, projectReviewGit } from "../../../src/backend/projects/project-review";
import {
  createProjectScheduler,
  type SchedulerAgent,
  type SchedulerBoard,
  type SchedulerItem,
  type SchedulerTurnEnd,
} from "../../../src/backend/projects/project-scheduler";
import { createProjectService } from "../../../src/backend/projects/project-service";
import { type ProjectRunRow, ProjectStore } from "../../../src/backend/projects/project-store";
import { SlpcStore } from "../../../src/backend/slpc-board/slpc-store";
import { projectGitInspector } from "../../../src/main/projects/project-git-inspector";

const root = await mkdtemp(join(tmpdir(), "brewbot-project-scheduler-"));
const errors: string[] = [];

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

const gitEnv = { ...process.env, GIT_TERMINAL_PROMPT: "0", GIT_OPTIONAL_LOCKS: "0" };
function git(cwd: string, args: readonly string[]): string {
  return execFileSync("git", ["-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", ...args], {
    cwd,
    env: gitEnv,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

function makeRepo(name: string): string {
  const path = realpathSync(mkdirSync(join(root, "repos", name), { recursive: true }) ?? join(root, "repos", name));
  git(path, ["init", "-b", "main"]);
  writeFileSync(join(path, "README.md"), "# fixture\n");
  git(path, ["add", "-A"]);
  git(path, ["commit", "-m", "Start project"]);
  return path;
}

function rootState(path: string): { head: string; status: string } {
  return { head: git(path, ["rev-parse", "HEAD"]), status: git(path, ["status", "--porcelain"]) };
}

type Reply = { answer: string; outcome?: string };
interface FakeThread {
  id: string;
  agentId: string;
  title: string;
  itemId: string;
  workspacePath: string;
  model: string | null;
  text: string;
  answer: string | null;
  turns: number;
}

class FakeAgent implements SchedulerAgent {
  readonly threads = new Map<string, FakeThread>();
  readonly opened: FakeThread[] = [];
  readonly sent: Array<{ taskId: string; text: string }> = [];
  readonly stopped: string[] = [];
  readonly failStop = new Set<string>();
  readonly archived = new Set<string>();
  readonly oneTurn = new Set<string>();
  readonly holdTitles = new Set<string>();
  readonly refuse = new Set<string>();
  readonly failSend = new Set<string>();
  readonly pending: Array<{ thread: FakeThread; outcome: string }> = [];
  readonly listeners = new Set<(event: SchedulerTurnEnd) => void>();
  behave: (thread: FakeThread, text: string) => Reply;
  #count = 0;

  constructor(behave: (thread: FakeThread, text: string) => Reply) {
    this.behave = behave;
  }

  name(agentId: string): string {
    return `Bot ${agentId}`;
  }

  oneTurnAtATime(agentId: string): boolean {
    return this.oneTurn.has(agentId);
  }

  cheaperModel(agentId: string): string | null {
    return agentId === "bot" ? "cheap-model" : null;
  }

  async openThread(input: {
    agentId: string;
    projectChannelId: string;
    itemId: string;
    title: string;
    text: string;
    workspacePath: string;
    blockedFolders: string[];
    model: string | null;
  }): Promise<string> {
    this.#count += 1;
    const thread: FakeThread = {
      id: `thread-${this.#count}`,
      agentId: input.agentId,
      title: input.title,
      itemId: input.itemId,
      workspacePath: input.workspacePath,
      model: input.model,
      text: input.text,
      answer: null,
      turns: 0,
    };
    if (this.refuse.has(input.title)) throw new Error("provider cannot block writes outside the worktree");
    this.threads.set(thread.id, thread);
    this.opened.push(thread);
    this.#turn(thread, input.text);
    return thread.id;
  }

  async send(input: { agentId: string; taskId: string; itemId: string; text: string }): Promise<void> {
    const thread = this.threads.get(input.taskId);
    assert.ok(thread, "send to a thread that exists");
    if (this.failSend.has(thread.title)) throw new Error("send refused by the provider");
    this.sent.push({ taskId: input.taskId, text: input.text });
    this.#turn(thread, input.text);
  }

  #turn(thread: FakeThread, text: string): void {
    thread.turns += 1;
    const reply = this.behave(thread, text);
    thread.answer = reply.answer;
    setTimeout(() => {
      if (this.holdTitles.has(thread.title)) this.pending.push({ thread, outcome: reply.outcome ?? "completed" });
      else this.#end(thread, reply.outcome ?? "completed");
    }, 5);
  }

  #end(thread: FakeThread, outcome: string): void {
    for (const listener of this.listeners)
      listener({ agentId: thread.agentId, taskId: thread.id, turnId: `turn-${thread.id}-${thread.turns}`, outcome });
  }

  release(): void {
    this.holdTitles.clear();
    for (const entry of this.pending.splice(0)) this.#end(entry.thread, entry.outcome);
  }

  crash(): void {
    this.pending.splice(0);
  }

  lastAnswer(_agentId: string, taskId: string): string | null {
    return this.threads.get(taskId)?.answer ?? null;
  }

  threadExists(_agentId: string, taskId: string): boolean {
    return this.threads.has(taskId);
  }

  async stop(_agentId: string, taskId: string): Promise<void> {
    if (this.failStop.has(taskId)) throw new Error("The provider did not answer the stop request.");
    this.stopped.push(taskId);
    for (let index = this.pending.length - 1; index >= 0; index -= 1)
      if (this.pending[index]?.thread.id === taskId) this.pending.splice(index, 1);
  }

  usage(): { tokensJson: string | null; costUsd: number | null } {
    return { tokensJson: '{"input":10,"output":5}', costUsd: 0.002 };
  }

  onTurnEnd(listener: (event: SchedulerTurnEnd) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}

class FakeBoard implements SchedulerBoard {
  readonly byChannel = new Map<string, SchedulerItem[]>();
  readonly notes: Array<{ itemId: string; detail: string }> = [];
  readonly activated: Array<{ channelId: string; itemId: string }> = [];
  failCreateTitle: string | null = null;
  readonly autoAccept = new Set<string>();
  readonly plannedCalls: Array<{ channelId: string; itemIds: string[] }> = [];
  private approvals = 0;

  planned(channelId: string, itemIds: string[]): void {
    this.plannedCalls.push({ channelId, itemIds });
    if (!this.autoAccept.has(channelId)) return;
    for (const itemId of itemIds) this.approve(channelId, Number(itemId), ++this.approvals);
  }

  items(channelId: string): SchedulerItem[] {
    return this.byChannel.get(channelId) ?? [];
  }

  note(_channelId: string, itemId: string, detail: string): void {
    this.notes.push({ itemId, detail });
  }

  activate(channelId: string, itemId: string): void {
    this.activated.push({ channelId, itemId });
  }

  createTask(channelId: string, _goalId: string, task: PlannedTask): string {
    if (this.failCreateTitle === task.title) throw new Error("the board refused the task");
    const items = this.items(channelId);
    const id = Math.max(0, ...items.map((item) => item.id)) + 1;
    items.push({
      id,
      title: task.title,
      description: task.description,
      criteria: task.criteria,
      state: "New",
      assigneeAgentId: task.assigneeAgentId,
      approvedAt: null,
      goal: false,
    });
    return String(id);
  }

  lastNote(itemId: string): string | undefined {
    return this.notes.filter((note) => note.itemId === itemId).at(-1)?.detail;
  }

  approve(channelId: string, id: number, at: number): void {
    const item = this.items(channelId).find((entry) => entry.id === id);
    assert.ok(item, `item ${id} exists`);
    item.approvedAt = `2027-01-01T00:00:${String(at).padStart(2, "0")}.000Z`;
  }

  setState(channelId: string, id: number, state: string): void {
    const item = this.items(channelId).find((entry) => entry.id === id);
    assert.ok(item, `item ${id} exists`);
    item.state = state;
  }
}

async function until(check: () => boolean, label: string, timeoutMs = 15000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!check()) {
    if (Date.now() > deadline) throw new Error(`timed out: ${label}`);
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

function item(id: number, title: string, fields: Partial<SchedulerItem> = {}): SchedulerItem {
  return {
    id,
    title,
    description: `${title} description`,
    criteria: `${title} is done`,
    state: "New",
    assigneeAgentId: "bot",
    approvedAt: `2027-01-01T00:00:${String(id).padStart(2, "0")}.000Z`,
    goal: false,
    ...fields,
  };
}

const db = new DatabaseSync(join(root, "brewbot.db"));
migrateBrewBotDatabase(db);
const store = new ProjectStore(db);
const board = new FakeBoard();

function project(
  channelId: string,
  members: string[],
  options: {
    mainBranch?: string;
    testCommand?: string | null;
    threadLimit?: number;
    models?: { light: string | null; medium: string | null; heavy: string | null };
  } = {},
): string {
  db.prepare("INSERT INTO projection_channels(channel_id, channel_json) VALUES (?, ?)").run(
    channelId,
    JSON.stringify({ leadAgentId: members[0], members: members.map((agentId) => ({ agentId })) }),
  );
  const repo = makeRepo(channelId);
  const stamp = "2027-01-01T00:00:00.000Z";
  store.insert({
    channelId,
    rootPath: repo,
    mainBranch: options.mainBranch ?? "main",
    mode: "simple",
    testCommand: options.testCommand ?? null,
    doneWhen: null,
    threadLimit: options.threadLimit ?? 4,
    models: options.models ?? { light: null, medium: null, heavy: null },
    createdAt: stamp,
    updatedAt: stamp,
  });
  return repo;
}

function workWrites(thread: FakeThread, name: string): void {
  writeFileSync(join(thread.workspacePath, `${name}-${thread.turns}.txt`), `${name} ${thread.turns}\n`);
}

const reviewPass = (): string =>
  JSON.stringify({
    verdict: "pass",
    summary: "The change matches the criteria.",
    criteria: [{ text: "the file exists", met: true, evidence: "a.txt" }],
  });

const defaultBehavior = (thread: FakeThread, text: string): Reply => {
  if (thread.title.startsWith("Review:")) return { answer: reviewPass() };
  if (thread.title.startsWith("Plan:")) return planner(thread, text);
  workWrites(thread, `item${thread.itemId}`);
  return { answer: `Wrote item ${thread.itemId}.` };
};

const planned = new Map<string, number>();
function planner(thread: FakeThread, _text: string): Reply {
  const turn = (planned.get(thread.title) ?? 0) + 1;
  planned.set(thread.title, turn);
  if (thread.title.includes("Bad goal") || turn === 1) return { answer: "I cannot output JSON right now." };
  return {
    answer: JSON.stringify({
      tasks: [
        {
          id: "t1",
          title: "Write A",
          description: "Write a.txt",
          criteria: "a.txt exists",
          assignee: "bot2",
          difficulty: "light",
          files: ["a.txt"],
          dependsOn: [],
        },
        {
          id: "t2",
          title: "Write B",
          description: "Write b.txt too",
          criteria: "b.txt exists",
          assignee: "lead",
          difficulty: "heavy",
          files: ["./a.txt"],
          dependsOn: [],
        },
      ],
    }),
  };
}

const agent = new FakeAgent(defaultBehavior);

const rulesByChannel = new Map<string, string>();

function makeScheduler(fakeAgent: FakeAgent = agent, fakeStore: ProjectStore = store, fakeBoard: FakeBoard = board) {
  return createProjectScheduler({
    store: fakeStore,
    isArchived: (channelId) => fakeAgent.archived.has(channelId),
    git: projectGit({ launch, dataRoot: join(root, "project-tasks") }),
    agent: fakeAgent,
    board: fakeBoard,
    confine: confineTestTarget,
    scratchFolder: (channelId) => join(root, "plan", channelId),
    documents: () => [],
    documentsFolder: (channelId) => join(root, "documents", channelId),
    channelRules: (channelId) => rulesByChannel.get(channelId) ?? "",
    report: (error) => errors.push(error instanceof Error ? error.message : String(error)),
    newId: () => randomUUID(),
  });
}

function runsOf(channelId: string, states: ProjectRunRow["state"][]): ProjectRunRow[] {
  return store.runsInState(channelId, states);
}

function stateOf(channelId: string, itemId: string): string | undefined {
  return store.latestRun(channelId, itemId)?.state;
}

function startedOf(channelId: string, itemId: string): boolean {
  return (store.latestRun(channelId, itemId)?.threadTaskId ?? null) !== null;
}

function runOf(channelId: string, itemId: string): ProjectRunRow {
  const run = store.latestRun(channelId, itemId);
  assert.ok(run, `run for item ${itemId}`);
  return run;
}

function createItem(channel: string, title: string): number {
  db.prepare("INSERT OR REPLACE INTO sqlite_sequence (name, seq) VALUES ('slpc_work_items', 899)").run();
  const created = new SlpcStore(db, () => "2027-01-01T10:00:00.000Z").create(
    { type: "Task", title, channelId: channel },
    "you",
  );
  return created.id;
}

async function conflictFixture(channel: string, schedulerGit: ProjectGit) {
  const repo = project(channel, ["bot"]);
  const itemId = createItem(channel, "Conflict item");
  writeFileSync(join(repo, "f.txt"), "base\n");
  git(repo, ["add", "-A"]);
  git(repo, ["commit", "-m", "Add f"]);
  board.byChannel.set(channel, [item(itemId, "Conflict item", { criteria: "f.txt is resolved" })]);
  store.setPlan(channel, String(itemId), "light", ["f.txt"], []);
  const scheduler = createProjectScheduler({
    store,
    git: schedulerGit,
    agent,
    board,
    confine: confineTestTarget,
    scratchFolder: (id) => join(root, "plan", id),
    documents: () => [],
    documentsFolder: (id) => join(root, "documents", id),
    channelRules: (id) => rulesByChannel.get(id) ?? "",
    report: (error) => errors.push(error instanceof Error ? error.message : String(error)),
    newId: () => randomUUID(),
  });
  const approval = createProjectApproval({
    database: db,
    store,
    git: projectGit({ launch, dataRoot: join(root, "project-tasks") }),
    bot: scheduler,
    rules: { instructions: () => "", save: async () => undefined },
    changed: () => undefined,
  });
  await scheduler.tick(channel);
  await until(() => stateOf(channel, String(itemId)) === "waiting", "reviewed");
  const reviewed = runOf(channel, String(itemId));
  writeFileSync(join(repo, "f.txt"), "main side\n");
  git(repo, ["commit", "-am", "Main change"]);
  const row = store.get(channel);
  assert.ok(row, "project row");
  await approval.approve(row, { channelId: channel, itemId, headSha: reviewed.headSha ?? "" }).then(
    () => undefined,
    () => undefined,
  );
  return { repo, itemId, scheduler, approval, row };
}

function conflictBehavior(seen: { markers: boolean; texts: string[] }) {
  const previous = agent.behave;
  agent.behave = (thread, text) => {
    if (thread.title !== "Conflict item") return previous(thread, text);
    const file = join(thread.workspacePath, "f.txt");
    if (text.includes("was merged into this worktree")) {
      seen.markers = readFileSync(file, "utf8").includes("<<<<<<<");
      seen.texts.push(text);
      writeFileSync(file, "resolved\n");
      return { answer: "Resolved f.txt" };
    }
    writeFileSync(file, "task side\n");
    return { answer: "Changed f.txt" };
  };
  return () => {
    agent.behave = previous;
  };
}

const scenarios: Array<[string, () => Promise<void>]> = [];

scenarios.push([
  "removing a bot: its thread stops on the next tick, the task needs a bot, and it starts again only with a member",
  async () => {
    // Own database, board and fake agent, so this case does not depend on the shared ones or on order.
    // The app calls tick on every project channel save; this scenario calls it the same way.
    const channel = "chan-remove";
    const ownDb = new DatabaseSync(":memory:");
    migrateBrewBotDatabase(ownDb);
    const ownStore = new ProjectStore(ownDb);
    const ownBoard = new FakeBoard();
    const own = new FakeAgent(defaultBehavior);
    const stamp = "2027-01-01T00:00:00.000Z";
    ownDb
      .prepare("INSERT INTO projection_channels(channel_id, channel_json) VALUES (?, ?)")
      .run(channel, JSON.stringify({ leadAgentId: "remover", members: [{ agentId: "remover" }, { agentId: "qc" }] }));
    ownStore.insert({
      channelId: channel,
      rootPath: makeRepo("chan-remove-own"),
      mainBranch: "main",
      mode: "simple",
      testCommand: null,
      doneWhen: null,
      threadLimit: 4,
      models: { light: null, medium: null, heavy: null },
      createdAt: stamp,
      updatedAt: stamp,
    });
    ownDb
      .prepare(
        `INSERT INTO slpc_work_items(id, type, title, state, channel_id, approved_at, goal, acceptance_criteria, created_at, updated_at)
         VALUES (40, 'Task', 'Remove me', 'Active', ?, ?, 0, 'Works', ?, ?)`,
      )
      .run(channel, stamp, stamp, stamp);
    ownBoard.byChannel.set(channel, [item(40, "Remove me", { assigneeAgentId: "remover" })]);
    ownStore.setPlan(channel, "40", "light", ["remove.txt"], []);
    own.holdTitles.add("Remove me");
    const scheduler = makeScheduler(own, ownStore, ownBoard);
    const stateNow = () => ownStore.latestRun(channel, "40")?.state;
    await scheduler.tick(channel);
    await until(() => ownStore.runsInState(channel, ["running"]).length === 1, "the bot runs the task");
    const thread = ownStore.latestRun(channel, "40")?.threadTaskId ?? null;
    ownDb
      .prepare("UPDATE projection_channels SET channel_json = ? WHERE channel_id = ?")
      .run(JSON.stringify({ leadAgentId: "qc", members: [{ agentId: "qc" }] }), channel);
    assert.equal(stateNow(), "running", "removing the member alone does not stop the thread");
    await scheduler.tick(channel);
    assert.equal(stateNow(), "dropped", "the tick drops the run");
    assert.ok(thread !== null && own.stopped.includes(thread), "the running thread is stopped");
    assert.equal(ownBoard.items(channel)[0]?.assigneeAgentId, "remover", "the task keeps its assignee");
    const needs = projectLoad(ownStore, channel, ["qc"]).tasks.find((task) => task.itemId === 40);
    assert.equal(needs?.column, "needsYou", "the task shows in Needs you");
    assert.equal(needs?.step, "blocked");
    assert.equal(needs?.reason, sourceText("error.projects.runBotLeft"));
    const opened = own.opened.length;
    await scheduler.tick(channel);
    assert.equal(own.opened.length, opened, "a task whose bot left is not started with a non-member");
    const handed = ownBoard.items(channel)[0];
    assert.ok(handed, "the item is on the board");
    handed.assigneeAgentId = "qc";
    await scheduler.resumeTask(channel, "40");
    await until(() => ownStore.latestRun(channel, "40")?.agentId === "qc", "Continue starts it with the new member");
    assert.equal(ownStore.latestRun(channel, "40")?.state, "running");
    own.release();
    // Wait for the open turns to finish before closing this database, so no save lands on a closed one.
    await until(() => ownStore.runsInState(channel, ["opening", "running", "review"]).length === 0, "turns end");
    scheduler.dispose();
    ownDb.close();
  },
]);

scenarios.push([
  "1 two independent tasks run at once; commits; root folder unchanged",
  async () => {
    const channel = "chan-a";
    const repo = project(channel, ["bot"]);
    board.byChannel.set(channel, [item(1, "Add alpha", {}), item(2, "Add beta", {})]);
    store.setPlan(channel, "1", "light", ["a.txt"], []);
    store.setPlan(channel, "2", "light", ["b.txt"], []);
    agent.holdTitles.add("Add alpha").add("Add beta");
    const before = rootState(repo);
    const scheduler = makeScheduler();
    await scheduler.tick(channel);
    await until(() => runsOf(channel, ["running"]).length === 2, "two running");
    agent.release();
    await until(() => runsOf(channel, ["waiting"]).length === 2, "both waiting");
    const commits = store.commitsPage(channel, 10, 0);
    assert.equal(commits.length, 2, "one commit per task");
    assert.deepEqual(rootState(repo), before, "root folder HEAD and status unchanged");
    const alpha = runOf(channel, "1");
    assert.equal(alpha.state, "waiting");
    assert.equal(alpha.testStatus ?? null, null, "no test command means no test status");
    assert.equal(JSON.parse(alpha.reviewNote ?? "{}").verdict, "pass", "review passed");
    assert.equal(alpha.tokensJson, '{"input":10,"output":5}');
    assert.equal(alpha.costUsd, 0.002);
    assert.equal(git(alpha.worktreePath, ["log", "-1", "--format=%s"]), "Add alpha");
    scheduler.dispose();
  },
]);

scenarios.push([
  "2 shared file and dependency hold tasks; landing frees them",
  async () => {
    const channel = "chan-b";
    project(channel, ["bot"]);
    board.byChannel.set(channel, [item(10, "First"), item(11, "Second"), item(12, "Third")]);
    store.setPlan(channel, "10", "medium", ["shared.txt"], []);
    store.setPlan(channel, "11", "medium", ["shared.txt"], []);
    store.setPlan(channel, "12", "medium", [], ["10"]);
    agent.holdTitles.add("First");
    const scheduler = makeScheduler();
    await scheduler.tick(channel);
    await until(() => runsOf(channel, ["running"]).length === 1, "first running");
    assert.equal(board.lastNote("11"), "Waits: shares shared.txt with task 10.");
    assert.equal(board.lastNote("12"), "Waits for task 10 to be Done.");
    assert.equal(board.lastNote("10"), "Running in a thread (model: cheaper).");
    agent.release();
    await until(() => stateOf(channel, "10") === "waiting", "first waiting");
    const first = runOf(channel, "10");
    store.updateRun({ ...first, state: "landed", landedSha: first.headSha });
    board.setState(channel, 10, "Closed");
    await scheduler.tick(channel);
    await until(() => runsOf(channel, ["running"]).length === 2, "second and third start");
    assert.deepEqual(
      runsOf(channel, ["running"])
        .map((run) => run.itemId)
        .sort(),
      ["11", "12"],
    );
    const third = agent.opened.find((thread) => thread.title === "Third");
    assert.match(third?.text ?? "", /Results of tasks this one depends on:\n- First: Wrote item 10\./);
    assert.doesNotMatch(third?.text ?? "", /Review|chat/);
    agent.release();
    scheduler.dispose();
  },
]);

scenarios.push([
  "3 thread limit 1 queues with a place, starts by itself when the turn ends",
  async () => {
    const channel = "chan-c";
    project(channel, ["bot"], { threadLimit: 1 });
    board.byChannel.set(channel, [item(20, "Queue one"), item(21, "Queue two")]);
    store.setPlan(channel, "20", "medium", ["c1.txt"], []);
    store.setPlan(channel, "21", "medium", ["c2.txt"], []);
    agent.holdTitles.add("Queue one");
    const scheduler = makeScheduler();
    await scheduler.tick(channel);
    await until(() => runsOf(channel, ["running"]).length === 1, "one running");
    assert.equal(board.lastNote("21"), "Waits: the thread limit is 1. Place 1 in line.");
    agent.release();
    await until(() => runsOf(channel, ["running"]).some((run) => run.itemId === "21"), "queued task starts itself");
    scheduler.dispose();
  },
]);

scenarios.push([
  "4 test fails, rework, then passes; a task that never passes stops after 3 rounds",
  async () => {
    const channel = "chan-d";
    project(channel, ["bot"], { testCommand: "test -f ok.txt" });
    board.byChannel.set(channel, [item(30, "Fix me"), item(31, "Never passes")]);
    const scheduler = makeScheduler();
    const behave = agent.behave;
    agent.behave = (thread, text) => {
      if (thread.itemId === "30" && !thread.title.startsWith("Review:")) {
        if (text.startsWith("Round ")) writeFileSync(join(thread.workspacePath, "ok.txt"), "ok\n");
        else workWrites(thread, "fix");
        return { answer: "Changed the file." };
      }
      if (thread.itemId === "31" && !thread.title.startsWith("Review:")) {
        workWrites(thread, "never");
        return { answer: "Changed again." };
      }
      return behave(thread, text);
    };
    await scheduler.tick(channel);
    await until(() => stateOf(channel, "30") === "waiting", "fixed task waiting");
    const fixed = runOf(channel, "30");
    assert.equal(fixed.testStatus, "passed");
    assert.equal(fixed.round, 2);
    await until(() => stateOf(channel, "31") === "waiting", "never task waiting");
    const never = runOf(channel, "31");
    assert.equal(never.testStatus, "failed");
    assert.equal(never.round, 3);
    assert.match(never.error ?? "", /No rounds are left after 3/);
    assert.match(never.testLog ?? "", /\S/);
    assert.equal(board.lastNote("31")?.startsWith("Needs you"), true);
    scheduler.dispose();
  },
]);

scenarios.push([
  "5 model by difficulty; no-change turn makes no commit; one turn at a time provider",
  async () => {
    const channel = "chan-e";
    project(channel, ["solo"], { models: { light: "light-model", medium: null, heavy: null } });
    board.byChannel.set(channel, [
      item(40, "No change", { assigneeAgentId: "solo" }),
      item(41, "Heavy work", { assigneeAgentId: "solo" }),
    ]);
    store.setPlan(channel, "40", "light", [], []);
    store.setPlan(channel, "41", "heavy", [], []);
    agent.oneTurn.add("solo");
    const behave = agent.behave;
    agent.behave = (thread, text) => {
      if (thread.itemId === "40" && !thread.title.startsWith("Review:")) return { answer: "Nothing to change." };
      return behave(thread, text);
    };
    const scheduler = makeScheduler();
    await scheduler.tick(channel);
    await until(() => runsOf(channel, ["running"]).length === 1, "first solo task running");
    assert.equal(board.lastNote("41"), "Waits: this provider runs one turn at a time, and the bot is busy.");
    await until(() => startedOf(channel, "41"), "second solo task starts after first turn");
    await until(() => stateOf(channel, "40") === "waiting", "no change waits");
    assert.equal(runOf(channel, "40").error, "The turn made no change, so nothing was committed.");
    assert.equal(store.commitsPage(channel, 10, 0).filter((commit) => commit.itemId === "40").length, 0);
    const light = agent.opened.find((thread) => thread.itemId === "40");
    const heavy = agent.opened.find((thread) => thread.itemId === "41");
    assert.equal(light?.model, "light-model");
    assert.equal(heavy?.model, null, "heavy work uses the bot's own model");
    scheduler.dispose();
  },
]);

scenarios.push([
  "6 a task that cannot get a worktree does not run and says why",
  async () => {
    const channel = "chan-f";
    project(channel, ["bot"], { mainBranch: "missing-branch" });
    board.byChannel.set(channel, [item(50, "No base")]);
    store.setPlan(channel, "50", "medium", [], []);
    const scheduler = makeScheduler();
    await scheduler.tick(channel);
    assert.equal(store.latestRun(channel, "50"), null, "no run row without a worktree");
    assert.match(board.lastNote("50") ?? "", /^Needs you: Not started: /);
    scheduler.dispose();
  },
]);

scenarios.push([
  "7 stop keeps the worktree; restart reconnects the same thread; resume continues it",
  async () => {
    const channel = "chan-g";
    project(channel, ["bot"]);
    board.byChannel.set(channel, [item(60, "Restart one"), item(61, "Stop me")]);
    store.setPlan(channel, "60", "medium", [], []);
    store.setPlan(channel, "61", "medium", [], []);
    agent.holdTitles.add("Restart one").add("Stop me");
    const first = makeScheduler();
    await first.tick(channel);
    await until(() => runsOf(channel, ["running"]).length === 2, "two running before restart");
    const threadsOf = (ids: string[]) => agent.opened.filter((thread) => ids.includes(thread.itemId)).length;
    const openedBefore = threadsOf(["60", "61"]);
    const worktreeBefore = runOf(channel, "60").worktreePath;
    first.dispose();
    agent.crash();
    const second = makeScheduler();
    await second.recover();
    assert.equal(threadsOf(["60", "61"]), openedBefore, "restart opens no second thread");
    assert.equal(runOf(channel, "60").worktreePath, worktreeBefore, "same worktree");
    assert.equal(agent.sent.filter((entry) => entry.text.includes("restarted")).length, 2);
    await until(() => agent.pending.length === 2 || agent.holdTitles.size === 2, "continued turns held");
    const stopped = runOf(channel, "61");
    await second.stop(stopped.runId);
    assert.equal(runOf(channel, "61").state, "waiting");
    assert.equal(agent.stopped.length, 1);
    await second.resume(runOf(channel, "61"), "Please keep going.");
    assert.equal(runOf(channel, "61").state, "running");
    assert.equal(threadsOf(["60", "61"]), openedBefore, "resume reuses the thread");
    agent.release();
    await until(() => runsOf(channel, ["waiting"]).length === 2, "both waiting after release");
    second.dispose();
  },
]);

scenarios.push([
  "8 goal: invalid JSON is asked again once; valid plan becomes tasks with an order; second failure is reported",
  async () => {
    const channel = "chan-h";
    project(channel, ["lead", "bot2"]);
    board.byChannel.set(channel, [
      item(70, "Build it", { goal: true, assigneeAgentId: null, approvedAt: null }),
      item(73, "Bad goal", { goal: true, assigneeAgentId: null, approvedAt: null }),
    ]);
    const scheduler = makeScheduler();
    await scheduler.plan(channel, "70");
    await until(() => board.items(channel).filter((entry) => !entry.goal).length === 2, "two tasks created");
    const [first, second] = board.items(channel).filter((entry) => !entry.goal);
    assert.ok(first && second, "two planned tasks");
    assert.equal(board.lastNote("70"), "Planned 2 tasks. They wait for approval.");
    const plan = store.planOf(channel);
    assert.deepEqual(plan.get(String(second.id))?.dependsOn, [String(first.id)], "shared file adds an order");
    assert.deepEqual(plan.get(String(first.id))?.files, ["a.txt"]);
    assert.equal(plan.get(String(first.id))?.difficulty, "light");
    assert.equal(first.approvedAt, null, "planned tasks wait for approval");
    assert.equal(second.assigneeAgentId, "bot2", "the lead does not take a code task when another bot can");
    await scheduler.plan(channel, "73");
    await until(() => (board.lastNote("73") ?? "").startsWith("The plan was not saved"), "bad plan reported");
    assert.match(board.lastNote("73") ?? "", /^The plan was not saved\. The reply has no JSON object/);
    scheduler.dispose();
  },
]);

scenarios.push([
  "9 a provider that cannot block writes refuses the thread; the run does not run",
  async () => {
    const channel = "chan-i";
    project(channel, ["bot"]);
    board.byChannel.set(channel, [item(80, "Refused task")]);
    store.setPlan(channel, "80", "medium", [], []);
    agent.refuse.add("Refused task");
    const scheduler = makeScheduler();
    await scheduler.tick(channel);
    await until(() => stateOf(channel, "80") === "waiting", "refused run waits");
    assert.equal(runOf(channel, "80").error, "Not started: provider cannot block writes outside the worktree");
    assert.match(board.lastNote("80") ?? "", /^Needs you: Not started: provider cannot block writes/);
    agent.refuse.clear();
    scheduler.dispose();
  },
]);

scenarios.push([
  "10 plan rules: paths stay in the repo, no cycles, known dependencies, at most 12 tasks",
  async () => {
    const task = (id: string, extra: Partial<{ files: string[]; dependsOn: string[]; assignee: string }> = {}) => ({
      id,
      title: id,
      description: "d",
      criteria: "c",
      assignee: "bot",
      difficulty: "light",
      files: [],
      dependsOn: [],
      ...extra,
    });
    const reply = (tasks: unknown[]) => JSON.stringify({ tasks });
    assert.throws(
      () => parsePlan(reply([task("a", { files: ["../outside.txt"] })]), ["bot"]),
      /not inside the repository/,
    );
    assert.throws(() => parsePlan(reply([task("a", { files: ["/etc/hosts"] })]), ["bot"]), /not inside the repository/);
    assert.throws(
      () => parsePlan(reply([task("a", { dependsOn: ["b"] }), task("b", { dependsOn: ["a"] })]), ["bot"]),
      /cycle/,
    );
    assert.throws(() => parsePlan(reply([task("a", { dependsOn: ["zzz"] })]), ["bot"]), /unknown task zzz/);
    assert.throws(() => parsePlan(reply([task("a", { assignee: "stranger" })]), ["bot"]), /outside the channel/);
    assert.throws(
      () => parsePlan(reply(Array.from({ length: 13 }, (_, index) => task(`t${index}`))), ["bot"]),
      /1 to 12 tasks/,
    );
    assert.throws(() => parsePlan("no json here", ["bot"]), /no JSON object/);
  },
]);

scenarios.push([
  "11 review: a reply that is not JSON is asked again once, then waits; a reply that is JSON is stored",
  async () => {
    const channel = "chan-review";
    project(channel, ["bot"]);
    board.byChannel.set(channel, [
      item(100, "Review once", { criteria: "the file exists" }),
      item(101, "Review twice", { criteria: "the file exists" }),
    ]);
    store.setPlan(channel, "100", "light", [], []);
    store.setPlan(channel, "101", "light", [], []);
    const replies = new Map<string, number>();
    const previous = agent.behave;
    agent.behave = (thread, text) => {
      if (thread.title === "Review: Review once" || thread.title === "Review: Review twice") {
        const count = (replies.get(thread.title) ?? 0) + 1;
        replies.set(thread.title, count);
        if (thread.title === "Review: Review twice" || count === 1) return { answer: "PASS, looks fine" };
        return { answer: reviewPass() };
      }
      return previous(thread, text);
    };
    const scheduler = makeScheduler();
    await scheduler.tick(channel);
    await until(() => stateOf(channel, "100") === "waiting" && stateOf(channel, "101") === "waiting", "both reviewed");
    agent.behave = previous;
    assert.equal(replies.get("Review: Review once"), 2, "asked again once");
    assert.equal(JSON.parse(runOf(channel, "100").reviewNote ?? "{}").verdict, "pass");
    assert.equal(replies.get("Review: Review twice"), 2, "asked again once, then waits");
    assert.match(runOf(channel, "101").error ?? "", /not valid JSON|no JSON object/);
    scheduler.dispose();
  },
]);

scenarios.push([
  "12 interrupted turn waits as stopped; removing an item stops its run and keeps the work copy",
  async () => {
    const channel = "chan-stop";
    const repo = project(channel, ["bot"]);
    board.byChannel.set(channel, [item(110, "Interrupt me"), item(111, "Remove me")]);
    store.setPlan(channel, "110", "light", [], []);
    store.setPlan(channel, "111", "light", [], []);
    const previous = agent.behave;
    agent.behave = (thread, text) =>
      thread.title === "Interrupt me" ? { answer: "", outcome: "interrupted" } : previous(thread, text);
    const scheduler = makeScheduler();
    agent.holdTitles.add("Remove me");
    await scheduler.tick(channel);
    await until(() => stateOf(channel, "110") === "waiting", "interrupted waits");
    agent.behave = previous;
    assert.equal(runOf(channel, "110").error, "Stopped by the person. The work copy is kept.");
    await until(() => stateOf(channel, "111") === "running", "removable run running");
    const removedPath = runOf(channel, "111").worktreePath;
    board.setState(channel, 111, "Removed");
    await scheduler.tick(channel);
    assert.equal(stateOf(channel, "111"), "dropped");
    assert.equal(existsSync(removedPath), true, "work copy kept");
    agent.release();
    assert.notEqual(rootState(repo).head, "", "root still readable");
    scheduler.dispose();
  },
]);

scenarios.push([
  "13 resume when the thread is gone opens a new thread that carries the reason and the criteria",
  async () => {
    const channel = "chan-resume";
    project(channel, ["bot"]);
    board.byChannel.set(channel, [item(120, "Resume item", { criteria: "Criteria line ZED" })]);
    store.setPlan(channel, "120", "light", [], []);
    const scheduler = makeScheduler();
    await scheduler.tick(channel);
    await until(() => stateOf(channel, "120") === "waiting", "ready for review");
    const before = runOf(channel, "120");
    agent.threads.delete(before.threadTaskId ?? "");
    await scheduler.resume(before, "MARKER-42 the header is wrong");
    await until(() => stateOf(channel, "120") === "waiting", "waits again");
    const reopened = agent.opened.filter((thread) => thread.title === "Resume item").at(-1);
    assert.ok(reopened, "a new thread opened");
    assert.match(reopened.text, /MARKER-42/);
    assert.match(reopened.text, /Criteria line ZED/);
    assert.equal(runOf(channel, "120").worktreePath, before.worktreePath, "same work copy");
    scheduler.dispose();
  },
]);

scenarios.push([
  "14 a send that fails rejects to the caller and the run goes back to waiting with the reason",
  async () => {
    const channel = "chan-send";
    project(channel, ["bot"]);
    board.byChannel.set(channel, [item(130, "Send item")]);
    store.setPlan(channel, "130", "light", [], []);
    const scheduler = makeScheduler();
    await scheduler.tick(channel);
    await until(() => stateOf(channel, "130") === "waiting", "ready for review");
    const run = runOf(channel, "130");
    agent.failSend.add("Send item");
    await assert.rejects(scheduler.resume(run, "try again"), /send refused by the provider/);
    agent.failSend.clear();
    const after = runOf(channel, "130");
    assert.equal(after.state, "waiting");
    assert.equal(after.error, "send refused by the provider");
    scheduler.dispose();
  },
]);

scenarios.push([
  "15 recover: a run that cannot reconnect waits with the reason; the later runs still continue",
  async () => {
    const channel = "chan-recover";
    project(channel, ["bot"]);
    board.byChannel.set(channel, [item(200, "Recover A"), item(201, "Recover B")]);
    store.setPlan(channel, "200", "light", [], []);
    store.setPlan(channel, "201", "light", [], []);
    agent.holdTitles.add("Recover A").add("Recover B");
    const first = makeScheduler();
    await first.tick(channel);
    await until(() => runsOf(channel, ["running"]).length === 2, "both running");
    first.dispose();
    agent.failSend.add("Recover A");
    const second = makeScheduler();
    await second.recover();
    agent.failSend.clear();
    assert.equal(runOf(channel, "200").state, "waiting");
    assert.equal(runOf(channel, "200").error, "send refused by the provider");
    assert.equal(runOf(channel, "201").state, "running", "the later run carried on");
    const threadB = runOf(channel, "201").threadTaskId ?? "";
    assert.ok(
      agent.sent.some((entry) => entry.taskId === threadB && entry.text.startsWith("BrewBot was restarted")),
      "continue prompt sent to the second run",
    );
    agent.release();
    second.dispose();
  },
]);

scenarios.push([
  "16 a bot that left drops its run; the item starts again with the new bot, on the kept work copy",
  async () => {
    const channel = "chan-left";
    project(channel, ["bot", "other"]);
    board.byChannel.set(channel, [item(210, "Hand over")]);
    store.setPlan(channel, "210", "light", [], []);
    agent.holdTitles.add("Hand over");
    const scheduler = makeScheduler();
    await scheduler.tick(channel);
    await until(() => stateOf(channel, "210") === "running", "running with the first bot");
    const first = runOf(channel, "210");
    db.prepare("UPDATE projection_channels SET channel_json = ? WHERE channel_id = ?").run(
      JSON.stringify({ leadAgentId: "other", members: [{ agentId: "other" }] }),
      channel,
    );
    await scheduler.tick(channel);
    assert.equal(stateOf(channel, "210"), "dropped");
    assert.equal(
      runOf(channel, "210").error,
      "This task needs a bot: its bot left the project. The work copy is kept. Assign a bot to continue.",
    );
    assert.equal(existsSync(first.worktreePath), true, "work copy kept");
    agent.release();
    const handed = board.items(channel)[0];
    if (handed) handed.assigneeAgentId = "other";
    db.prepare("UPDATE projection_channels SET channel_json = ? WHERE channel_id = ?").run(
      JSON.stringify({ leadAgentId: "other", members: [{ agentId: "bot" }, { agentId: "other" }] }),
      channel,
    );
    await scheduler.tick(channel);
    await until(() => runOf(channel, "210").agentId === "other", "the new bot starts the item");
    assert.equal(runOf(channel, "210").worktreePath, first.worktreePath, "same work copy");
    scheduler.dispose();
  },
]);

scenarios.push([
  "17 a task whose work copy cannot open shows a hold and tries again only on a user action",
  async () => {
    const channel = "chan-hold";
    project(channel, ["bot"], { mainBranch: "missing-branch" });
    board.byChannel.set(channel, [item(220, "Cannot open")]);
    store.setPlan(channel, "220", "medium", [], []);
    let opens = 0;
    const real = projectGit({ launch, dataRoot: join(root, "project-tasks") });
    const scheduler = createProjectScheduler({
      store,
      git: {
        ...real,
        openTask: (input) => {
          opens += 1;
          return real.openTask(input);
        },
      },
      agent,
      board,
      confine: confineTestTarget,
      scratchFolder: (channelId) => join(root, "plan", channelId),
      documents: () => [],
      documentsFolder: (channelId) => join(root, "documents", channelId),
      channelRules: (channelId) => rulesByChannel.get(channelId) ?? "",
      report: (error) => errors.push(error instanceof Error ? error.message : String(error)),
      newId: () => randomUUID(),
    });
    await scheduler.tick(channel);
    await scheduler.tick(channel);
    assert.equal(opens, 1, "no retry from a plain tick");
    assert.match(
      store.holdsOf(channel).find((hold) => hold.itemId === "220")?.reason ?? "",
      /^Needs you: Not started: /,
    );
    scheduler.route(channel, "220");
    await until(() => opens === 2, "retried by a user action");
    scheduler.dispose();
  },
]);

scenarios.push([
  "18 planning: a goal whose thread cannot open says why and can be planned again; a plan that fails halfway leaves nothing",
  async () => {
    const channel = "chan-plan-fail";
    project(channel, ["bot"]);
    board.byChannel.set(channel, [item(230, "Goal Fail", { goal: true }), item(231, "Goal Split", { goal: true })]);
    const scheduler = makeScheduler();
    agent.refuse.add("Plan: Goal Fail");
    scheduler.route(channel, "230");
    await until(() => (board.lastNote("230") ?? "").startsWith("Needs you: Planning did not start"), "goal says why");
    agent.refuse.clear();
    scheduler.route(channel, "230");
    await until(() => agent.opened.some((thread) => thread.title === "Plan: Goal Fail"), "planning again");
    board.failCreateTitle = "Write B";
    scheduler.route(channel, "231");
    await until(() => (board.lastNote("231") ?? "").startsWith("The plan was not saved"), "halfway failure reported");
    board.failCreateTitle = null;
    assert.deepEqual(store.planOf(channel).size, 0, "no half plan stays");
    assert.equal(
      store.planThreadsOf(channel).some((thread) => thread.goalId === "231"),
      false,
    );
    scheduler.dispose();
  },
]);

scenarios.push([
  "19 stopping a run starts the next waiting task at once, without a turn end",
  async () => {
    const channel = "chan-stop-tick";
    project(channel, ["bot"], { threadLimit: 1 });
    board.byChannel.set(channel, [item(240, "Stop first"), item(241, "Stop second")]);
    store.setPlan(channel, "240", "light", [], []);
    store.setPlan(channel, "241", "light", [], []);
    agent.holdTitles.add("Stop first");
    const scheduler = makeScheduler();
    await scheduler.tick(channel);
    await until(() => stateOf(channel, "240") === "running", "first running");
    assert.match(board.lastNote("241") ?? "", /^Waits: the thread limit is 1/);
    await scheduler.stop(runOf(channel, "240").runId);
    await until(() => stateOf(channel, "241") === "running", "second starts after stop");
    agent.release();
    scheduler.dispose();
  },
]);

scenarios.push([
  "20 a reviewer on a one-turn provider is counted as busy",
  async () => {
    const channel = "chan-reviewer";
    project(channel, ["botA", "botB"]);
    board.byChannel.set(channel, [
      item(250, "Review pair", { assigneeAgentId: "botA" }),
      item(251, "Busy reviewer", { assigneeAgentId: "botB", approvedAt: null }),
    ]);
    store.setPlan(channel, "250", "light", [], []);
    store.setPlan(channel, "251", "light", [], []);
    agent.oneTurn.add("botB");
    agent.holdTitles.add("Review: Review pair");
    const scheduler = makeScheduler();
    await scheduler.tick(channel);
    await until(() => runOf(channel, "250").state === "review", "review opened on botB");
    board.approve(channel, 251, 251);
    await scheduler.tick(channel);
    assert.equal(board.lastNote("251"), "Waits: this provider runs one turn at a time, and the bot is busy.");
    agent.release();
    await until(() => stateOf(channel, "251") === "waiting", "second item finished after the reviewer was free");
    scheduler.dispose();
  },
]);

scenarios.push([
  "21 restart during a review asks for the review again instead of judging an old answer",
  async () => {
    const channel = "chan-review-restart";
    project(channel, ["bot", "reviewer"]);
    board.byChannel.set(channel, [item(260, "Cut review")]);
    store.setPlan(channel, "260", "light", [], []);
    agent.holdTitles.add("Review: Cut review");
    const first = makeScheduler();
    await first.tick(channel);
    await until(
      () => runOf(channel, "260").state === "review" && runOf(channel, "260").reviewThreadId !== null,
      "review running",
    );
    first.dispose();
    const second = makeScheduler();
    await second.recover();
    const reviewThread = runOf(channel, "260").reviewThreadId ?? "";
    assert.ok(
      agent.sent.some((entry) => entry.taskId === reviewThread && entry.text.startsWith("Review the change on branch")),
      "review asked again",
    );
    assert.equal(runOf(channel, "260").state, "review");
    agent.release();
    await until(() => stateOf(channel, "260") === "waiting", "review judged after release");
    second.dispose();
  },
]);

scenarios.push([
  "22 an exception while finishing the work waits with the reason",
  async () => {
    const channel = "chan-finish";
    project(channel, ["bot"]);
    board.byChannel.set(channel, [item(270, "Finish fails")]);
    store.setPlan(channel, "270", "light", [], []);
    const real = projectGit({ launch, dataRoot: join(root, "project-tasks") });
    const scheduler = createProjectScheduler({
      store,
      git: {
        ...real,
        commitTask: () => {
          throw new Error("commit disk full");
        },
      },
      agent,
      board,
      confine: confineTestTarget,
      scratchFolder: (channelId) => join(root, "plan", channelId),
      documents: () => [],
      documentsFolder: (channelId) => join(root, "documents", channelId),
      channelRules: (channelId) => rulesByChannel.get(channelId) ?? "",
      report: () => undefined,
      newId: () => randomUUID(),
    });
    await scheduler.tick(channel);
    await until(() => stateOf(channel, "270") === "waiting", "finish failure waits");
    assert.equal(runOf(channel, "270").error, "commit disk full");
    assert.equal(board.lastNote("270"), "Needs you: commit disk full");
    scheduler.dispose();
  },
]);

scenarios.push([
  "23 conflict: land conflicts, send back merges main into the work copy, the bot resolves, the second approval lands",
  async () => {
    const channel = "chan-conflict";
    const seen: { markers: boolean; texts: string[] } = { markers: false, texts: [] };
    const restore = conflictBehavior(seen);
    const fixture = await conflictFixture(channel, projectGit({ launch, dataRoot: join(root, "project-tasks") }));
    const conflicted = runOf(channel, String(fixture.itemId));
    assert.equal(conflicted.state, "waiting");
    assert.ok(conflictFilesOf(conflicted.error) !== null, "the conflict is stored on the run");
    await fixture.approval.sendBack(fixture.row, {
      channelId: channel,
      itemId: fixture.itemId,
      reason: "Bring main in and resolve it",
    });
    await until(
      () =>
        stateOf(channel, String(fixture.itemId)) === "waiting" &&
        runOf(channel, String(fixture.itemId)).headSha !== conflicted.headSha,
      "resolved and reviewed",
    );
    assert.equal(seen.markers, true, "the work copy had conflict markers");
    assert.match(seen.texts[0] ?? "", /f\.txt/, "the prompt names the conflicting file");
    const resolved = runOf(channel, String(fixture.itemId));
    await fixture.approval.approve(fixture.row, {
      channelId: channel,
      itemId: fixture.itemId,
      headSha: resolved.headSha ?? "",
    });
    assert.equal(runOf(channel, String(fixture.itemId)).state, "landed");
    assert.equal(readFileSync(join(fixture.repo, "f.txt"), "utf8"), "resolved\n");
    restore();
    fixture.scheduler.dispose();
  },
]);

scenarios.push([
  "24 conflict: when the merge of main reports clean, the bot gets the reason without the conflict text",
  async () => {
    const channel = "chan-clean";
    const seen: { markers: boolean; texts: string[] } = { markers: false, texts: [] };
    const restore = conflictBehavior(seen);
    const core = projectGit({ launch, dataRoot: join(root, "project-tasks") });
    const fixture = await conflictFixture(channel, {
      ...core,
      mergeMain: () => Effect.succeed({ status: "clean", files: [] }),
    });
    await fixture.approval.sendBack(fixture.row, {
      channelId: channel,
      itemId: fixture.itemId,
      reason: "Try again",
    });
    await until(() => seen.texts.length > 0 || stateOf(channel, String(fixture.itemId)) === "waiting", "sent");
    assert.equal(seen.texts.length, 0, "no conflict prompt when the merge is clean");
    assert.ok(
      agent.sent.some((entry) => entry.text.includes("Try again")),
      "the person's reason is sent",
    );
    restore();
    fixture.scheduler.dispose();
  },
]);

scenarios.push([
  "25 conflict: when merging main throws, the run waits with that reason and the conflict is still offered",
  async () => {
    const channel = "chan-merge-fails";
    const seen: { markers: boolean; texts: string[] } = { markers: false, texts: [] };
    const restore = conflictBehavior(seen);
    const core = projectGit({ launch, dataRoot: join(root, "project-tasks") });
    const fixture = await conflictFixture(channel, { ...core, mergeMain: () => Effect.fail(projectGitError("dirty")) });
    await fixture.approval.sendBack(fixture.row, {
      channelId: channel,
      itemId: fixture.itemId,
      reason: "Merge please",
    });
    const after = runOf(channel, String(fixture.itemId));
    assert.equal(after.state, "waiting");
    assert.ok(conflictFilesOf(after.error) !== null, "the conflict is still offered");
    assert.equal(board.lastNote(String(fixture.itemId)), `Needs you: ${projectGitError("dirty").message}`);
    restore();
    fixture.scheduler.dispose();
  },
]);

scenarios.push([
  "22 channel rules reach a new thread at its start and a running thread at its next turn",
  async () => {
    const channel = "chan-rules";
    project(channel, ["bot"]);
    board.byChannel.set(channel, [item(300, "Rules task")]);
    store.setPlan(channel, "300", "light", [], []);
    rulesByChannel.set(channel, "Always write tests first");
    agent.holdTitles.add("Rules task");
    const scheduler = makeScheduler();
    await scheduler.tick(channel);
    const opened = agent.opened.find((thread) => thread.title === "Rules task");
    assert.ok(
      opened?.text.includes(
        "Channel rules from the person. Follow them. The limits that BrewBot gives in this message always win over them:\nAlways write tests first",
      ),
    );
    rulesByChannel.set(channel, "Use the new naming");
    await scheduler.resume(runOf(channel, "300"), "try again");
    const sent = agent.sent.at(-1)?.text ?? "";
    assert.ok(sent.includes("Use the new naming"), "the running thread gets the new rules on its next turn");
    assert.ok(!sent.includes("Always write tests first"), "the old rules are gone");
    agent.release();
    await until(() => stateOf(channel, "300") === "waiting", "running thread finished");
    rulesByChannel.delete(channel);
    scheduler.dispose();
  },
]);

scenarios.push([
  "43 a rule changed while the task runs reaches the review thread at its next turn",
  async () => {
    const channel = "chan-review-rules";
    project(channel, ["bot", "reviewer"]);
    board.byChannel.set(channel, [item(320, "Review rules")]);
    store.setPlan(channel, "320", "light", [], []);
    rulesByChannel.set(channel, "Old review rule");
    agent.holdTitles.add("Review rules");
    const scheduler = makeScheduler();
    await scheduler.tick(channel);
    await until(() => agent.opened.some((thread) => thread.title === "Review rules"), "task thread running");
    rulesByChannel.set(channel, "New review rule");
    agent.release();
    await until(() => stateOf(channel, "320") === "waiting", "review judged");
    const review = agent.opened.find((thread) => thread.title === "Review: Review rules");
    assert.ok(review?.text.includes("New review rule"), "the review thread gets the new rule");
    assert.ok(!review?.text.includes("Old review rule"), "the old rule is gone from the review");
    rulesByChannel.delete(channel);
    scheduler.dispose();
  },
]);

scenarios.push([
  "27 a planned task that is not approved does not start",
  async () => {
    const channel = "chan-not-approved";
    project(channel, ["bot"]);
    board.byChannel.set(channel, [item(310, "Waiting task", { approvedAt: null })]);
    store.setPlan(channel, "310", "light", [], []);
    const scheduler = makeScheduler();
    await scheduler.tick(channel);
    assert.equal(runsOf(channel, ["opening", "running", "review", "waiting", "landed", "failed", "dropped"]).length, 0);
    assert.ok(!agent.opened.some((thread) => thread.title === "Waiting task"), "no thread opened for it");
    board.approve(channel, 310, 310);
    await scheduler.tick(channel);
    await until(() => stateOf(channel, "310") !== undefined, "approved task starts");
    scheduler.dispose();
  },
]);

scenarios.push([
  "26 the real project service stops a task, refuses to resume a task ready for review, and resumes a stopped one",
  async () => {
    const channel = "chan-service";
    project(channel, ["bot"]);
    board.byChannel.set(channel, [item(280, "Service task", {})]);
    store.setPlan(channel, "280", "light", ["svc.txt"], []);
    agent.holdTitles.add("Service task");
    const core = projectGit({ launch, dataRoot: join(root, "project-tasks") });
    const scheduler = makeScheduler();
    const service = createProjectService({
      store,
      tasks: scheduler,
      approval: createProjectApproval({
        database: db,
        store,
        git: core,
        bot: scheduler,
        rules: { instructions: () => "", save: async () => undefined },
        changed: () => undefined,
      }),
      git: projectGitInspector(core),
      reviewGit: projectReviewGit(core),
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
      isDirectory: async (path) => existsSync(path),
      protectedFolder: async () => false,
      homeFolder: root,
    });
    await scheduler.tick(channel);
    await until(() => stateOf(channel, "280") === "running", "running");
    await service.stopTask({ channelId: channel, itemId: 280 });
    const stopped = runOf(channel, "280");
    assert.equal(stopped.state, "waiting");
    assert.equal(stopped.error, "Stopped by the person. The work copy is kept.");
    assert.equal(existsSync(stopped.worktreePath), true, "work copy kept");

    store.updateRun({ ...stopped, error: null, headSha: stopped.baseSha });
    await assert.rejects(service.resumeTask({ channelId: channel, itemId: 280 }), /ready for review/);

    store.updateRun({ ...stopped, error: "Stopped by the person. The work copy is kept.", headSha: null });
    const sentBefore = agent.sent.length;
    await service.resumeTask({ channelId: channel, itemId: 280 });
    assert.equal(stateOf(channel, "280"), "running");
    assert.equal(agent.sent.length, sentBefore + 1, "the same thread gets the continue message");
    agent.release();
    scheduler.dispose();
  },
]);

scenarios.push([
  "28 no project model set: light and medium use the cheaper model of the bot's provider, heavy uses the bot's own model",
  async () => {
    const channel = "chan-no-models";
    project(channel, ["bot"], { models: { light: null, medium: null, heavy: null } });
    board.byChannel.set(channel, [
      item(3100, "Light no setting", {}),
      item(3101, "Medium no setting", {}),
      item(3102, "Heavy no setting", {}),
    ]);
    store.setPlan(channel, "3100", "light", [], []);
    store.setPlan(channel, "3101", "medium", [], []);
    store.setPlan(channel, "3102", "heavy", [], []);
    agent.holdTitles.add("Light no setting").add("Medium no setting").add("Heavy no setting");
    const scheduler = makeScheduler();
    await scheduler.tick(channel);
    await until(() => runsOf(channel, ["running"]).length === 3, "three running");
    const modelOf = (itemId: string) => agent.opened.find((thread) => thread.itemId === itemId)?.model;
    assert.equal(modelOf("3100"), "cheap-model", "light uses the cheaper model");
    assert.equal(modelOf("3101"), "cheap-model", "medium uses the cheaper model");
    assert.equal(modelOf("3102"), null, "heavy uses the bot's own model");
    agent.release();
    scheduler.dispose();
  },
]);

scenarios.push([
  "29 a run whose thread cannot be stopped is still dropped, the other runs keep going, and the failure is reported",
  async () => {
    const channel = "chan-drop-fails";
    project(channel, ["bot"]);
    board.byChannel.set(channel, [item(3200, "Drop A", {}), item(3201, "Keep B", {})]);
    store.setPlan(channel, "3200", "light", [], []);
    store.setPlan(channel, "3201", "light", [], []);
    agent.holdTitles.add("Drop A").add("Keep B");
    const scheduler = makeScheduler();
    await scheduler.tick(channel);
    await until(() => runsOf(channel, ["running"]).length === 2, "both running");
    const threadA = runOf(channel, "3200").threadTaskId ?? "";
    agent.failStop.add(threadA);
    board.byChannel.set(channel, [item(3200, "Drop A", { state: "Removed" }), item(3201, "Keep B", {})]);
    await scheduler.tick(channel);
    assert.equal(stateOf(channel, "3200"), "dropped", "the dropped state is saved even though the stop failed");
    assert.equal(stateOf(channel, "3201"), "running", "the other run keeps going");
    assert.ok(
      errors.some((text) => text === "The provider did not answer the stop request."),
      "the failure is reported",
    );
    errors.length = 0;
    agent.failStop.clear();
    agent.release();
    scheduler.dispose();
  },
]);

scenarios.push([
  "30 an archived channel starts no task; unarchived it starts again",
  async () => {
    const channel = "chan-archived";
    project(channel, ["bot"]);
    board.byChannel.set(channel, [item(3300, "Archived task", {})]);
    store.setPlan(channel, "3300", "light", [], []);
    agent.archived.add(channel);
    const scheduler = makeScheduler();
    await scheduler.tick(channel);
    assert.equal(runsOf(channel, ["opening", "running", "review", "waiting"]).length, 0, "no run while archived");
    agent.archived.delete(channel);
    await scheduler.tick(channel);
    await until(() => runsOf(channel, ["running", "waiting"]).length === 1, "starts after unarchive");
    scheduler.dispose();
  },
]);

scenarios.push([
  "31 a commit after the review sends the run back to review; approval with the reviewed commit is refused",
  async () => {
    const channel = "chan-moved-head";
    project(channel, ["bot"]);
    board.byChannel.set(channel, [item(3400, "Moved head", {})]);
    store.setPlan(channel, "3400", "light", [], []);
    const core = projectGit({ launch, dataRoot: join(root, "project-tasks") });
    const scheduler = makeScheduler();
    await scheduler.tick(channel);
    await until(() => stateOf(channel, "3400") === "waiting" && runOf(channel, "3400").headSha !== null, "ready");
    const ready = runOf(channel, "3400");
    const reviewedHead = ready.headSha ?? "";
    const worktree = ready.worktreePath;
    writeFileSync(join(worktree, "later.txt"), "after the review\n");
    git(worktree, ["add", "-A"]);
    git(worktree, ["commit", "-m", "Later change"]);
    const newHead = git(worktree, ["rev-parse", "HEAD"]).trim();
    await scheduler.tick(channel);
    await until(
      () => runOf(channel, "3400").headSha === newHead && stateOf(channel, "3400") === "waiting",
      "reviewed again",
    );
    assert.notEqual(newHead, reviewedHead);
    const approval = createProjectApproval({
      database: db,
      store,
      git: core,
      bot: scheduler,
      rules: { instructions: () => "", save: async () => undefined },
      changed: () => undefined,
    });
    const row = store.get(channel);
    assert.ok(row, "project row");
    await assert.rejects(approval.approve(row, { channelId: channel, itemId: 3400, headSha: reviewedHead }));
    scheduler.dispose();
  },
]);

scenarios.push([
  "31b a person's edit is checked again, and a send back tells the bot which files to keep",
  async () => {
    const channel = "chan-person-edit";
    project(channel, ["bot"]);
    board.byChannel.set(channel, [item(3450, "Person edit", {})]);
    store.setPlan(channel, "3450", "light", [], []);
    const core = projectGit({ launch, dataRoot: join(root, "project-tasks") });
    const scheduler = makeScheduler();
    await scheduler.tick(channel);
    await until(() => stateOf(channel, "3450") === "waiting" && runOf(channel, "3450").headSha !== null, "ready");
    const ready = runOf(channel, "3450");
    store.updateRun({ ...ready, error: "No rounds are left." });
    const row = store.get(channel);
    assert.ok(row, "project row");
    const approval = createProjectApproval({
      database: db,
      store,
      git: core,
      bot: scheduler,
      rules: { instructions: () => "", save: async () => undefined },
      changed: () => undefined,
    });
    const [path = ""] = git(ready.worktreePath, ["diff", "--name-only", ready.baseSha, "HEAD"]).trim().split("\n");
    const file = await approval.readFile(row, 3450, path);
    const headSha = ready.headSha ?? "";
    await approval.saveFiles(row, {
      channelId: channel,
      itemId: 3450,
      headSha,
      files: [{ path, hash: file.hash, text: `${file.text}by hand\n` }],
    });
    await until(
      () => runOf(channel, "3450").headSha !== headSha && stateOf(channel, "3450") === "waiting",
      "reviewed again",
    );
    assert.equal(runOf(channel, "3450").error, null);
    await scheduler.resume(runOf(channel, "3450"), "Change the title");
    const sent = agent.sent.at(-1)?.text ?? "";
    assert.ok(sent.includes("edited these files by hand") && sent.includes(`- ${path}`), sent);
    scheduler.dispose();
  },
]);

scenarios.push([
  "32 a project with one bot reviews with that bot and says so; the review is not blocked",
  async () => {
    const channel = "chan-one-bot";
    project(channel, ["bot"]);
    board.byChannel.set(channel, [item(3500, "Solo review", {})]);
    store.setPlan(channel, "3500", "light", [], []);
    const scheduler = makeScheduler();
    await scheduler.tick(channel);
    await until(() => stateOf(channel, "3500") === "waiting" && runOf(channel, "3500").headSha !== null, "ready");
    assert.equal(runOf(channel, "3500").reviewAgentId, "bot", "the same bot reviews");
    assert.equal(stateOf(channel, "3500"), "waiting");
    scheduler.dispose();
  },
]);

scenarios.push([
  "33 stop does not wait for a running test; a test result that arrives after the stop is ignored",
  async () => {
    const channel = "chan-slow-test";
    project(channel, ["bot"], { testCommand: "slow" });
    board.byChannel.set(channel, [item(3700, "Slow test", {})]);
    store.setPlan(channel, "3700", "light", [], []);
    let startedTest = false;
    let release = (): void => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const core = projectGit({ launch, dataRoot: join(root, "project-tasks") });
    const scheduler = createProjectScheduler({
      store,
      git: {
        ...core,
        testTask: () =>
          Effect.promise(async () => {
            startedTest = true;
            await gate;
            return { status: "passed" as const };
          }),
      },
      agent,
      board,
      confine: confineTestTarget,
      scratchFolder: (channelId) => join(root, "plan", channelId),
      documents: () => [],
      documentsFolder: (channelId) => join(root, "documents", channelId),
      channelRules: () => "",
      report: (error) => errors.push(error instanceof Error ? error.message : String(error)),
      newId: () => randomUUID(),
    });
    await scheduler.tick(channel);
    await until(() => startedTest, "the test is running");
    const runId = runOf(channel, "3700").runId;
    const stopped = scheduler.stop(runId);
    const timedOut = await Promise.race([
      stopped.then(() => false),
      new Promise<boolean>((resolve) => setTimeout(() => resolve(true), 3000)),
    ]);
    assert.equal(timedOut, false, "stop returns while the test is still running");
    assert.equal(stateOf(channel, "3700"), "waiting");
    release();
    await new Promise((resolve) => setTimeout(resolve, 200));
    assert.equal(stateOf(channel, "3700"), "waiting", "a late test result does not change a stopped run");
    assert.equal(runOf(channel, "3700").error, "Stopped by the person. The work copy is kept.");
    scheduler.dispose();
  },
]);

scenarios.push([
  "34 a chat commit that breaks the test sends the waiting run back through the test; the broken head is never ready",
  async () => {
    const channel = "chan-chat-break";
    project(channel, ["bot"], { testCommand: "test -f ok.txt" });
    board.byChannel.set(channel, [item(3600, "Chat break", {})]);
    store.setPlan(channel, "3600", "light", [], []);
    const prior = agent.behave;
    agent.behave = (thread, text) => {
      if (thread.itemId === "3600" && !thread.title.startsWith("Review:")) {
        if (!existsSync(join(thread.workspacePath, "ok.txt")))
          writeFileSync(join(thread.workspacePath, "ok.txt"), "ok\n");
        return { answer: "Done." };
      }
      return prior(thread, text);
    };
    const scheduler = makeScheduler();
    await scheduler.tick(channel);
    await until(
      () => stateOf(channel, "3600") === "waiting" && runOf(channel, "3600").testStatus === "passed",
      "ready with a passed test",
    );
    const worktree = runOf(channel, "3600").worktreePath;
    git(worktree, ["rm", "-q", "ok.txt"]);
    git(worktree, ["commit", "-m", "Chat removes the test file"]);
    const brokenHead = git(worktree, ["rev-parse", "HEAD"]).trim();
    await scheduler.tick(channel);
    await until(
      () => runOf(channel, "3600").headSha === brokenHead && runOf(channel, "3600").testStatus === "failed",
      "the new head is tested and fails",
    );
    const after = runOf(channel, "3600");
    assert.notEqual(after.testStatus, "passed", "the old pass is not shown for the broken head");
    assert.ok(after.state !== "waiting" || after.error !== null, "the broken head does not become ready");
    agent.behave = prior;
    scheduler.dispose();
  },
]);

scenarios.push([
  "35 the app closes while a test runs; after restart the test runs again on the same commit",
  async () => {
    const channel = "chan-restart-test";
    project(channel, ["bot"], { testCommand: "true" });
    board.byChannel.set(channel, [item(3800, "Restart during test", {})]);
    store.setPlan(channel, "3800", "light", [], []);
    const core = projectGit({ launch, dataRoot: join(root, "project-tasks") });
    const hanging = createProjectScheduler({
      store,
      git: {
        ...core,
        testTask: () => Effect.promise(() => new Promise<never>(() => undefined)),
      },
      agent,
      board,
      confine: confineTestTarget,
      scratchFolder: (channelId) => join(root, "plan", channelId),
      documents: () => [],
      documentsFolder: (channelId) => join(root, "documents", channelId),
      channelRules: () => "",
      report: (error) => errors.push(error instanceof Error ? error.message : String(error)),
      newId: () => randomUUID(),
    });
    await hanging.tick(channel);
    await until(() => runOf(channel, "3800").headSha !== null, "the test is waiting on the commit");
    hanging.dispose();
    const headBeforeRestart = runOf(channel, "3800").headSha;
    const reran: string[] = [];
    const restarted = createProjectScheduler({
      store,
      git: {
        ...core,
        testTask: (task, command, confine) => {
          reran.push(command);
          return core.testTask(task, command, confine);
        },
      },
      agent,
      board,
      confine: confineTestTarget,
      scratchFolder: (channelId) => join(root, "plan", channelId),
      documents: () => [],
      documentsFolder: (channelId) => join(root, "documents", channelId),
      channelRules: () => "",
      report: (error) => errors.push(error instanceof Error ? error.message : String(error)),
      newId: () => randomUUID(),
    });
    await restarted.recover();
    await until(() => stateOf(channel, "3800") !== "running", "the run leaves running after restart");
    assert.equal(reran.filter((command) => command === "true").length, 1, "the interrupted test runs again once");
    assert.equal(runOf(channel, "3800").headSha, headBeforeRestart, "the commit did not change");
    assert.equal(runOf(channel, "3800").testStatus, "passed");
    restarted.dispose();
  },
]);

scenarios.push([
  "36 deleting a project channel during a running task stops its threads; nothing starts after and a late test result does nothing",
  async () => {
    const channel = "chan-deleted-running";
    let aborted = false;
    project(channel, ["bot"], { testCommand: "slow" });
    board.byChannel.set(channel, [item(3900, "Deleted mid task", {})]);
    store.setPlan(channel, "3900", "light", [], []);
    let startedTest = false;
    let release = (): void => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const core = projectGit({ launch, dataRoot: join(root, "project-tasks") });
    const scheduler = createProjectScheduler({
      store,
      git: {
        ...core,
        testTask: (_task, _command, _confine, signal) =>
          Effect.promise(async () => {
            startedTest = true;
            signal?.addEventListener("abort", () => (aborted = true));
            await gate;
            return { status: "passed" as const };
          }),
      },
      agent,
      board,
      confine: confineTestTarget,
      scratchFolder: (channelId) => join(root, "plan", channelId),
      documents: () => [],
      documentsFolder: (channelId) => join(root, "documents", channelId),
      channelRules: () => "",
      report: (error) => errors.push(error instanceof Error ? error.message : String(error)),
      newId: () => randomUUID(),
      isArchived: (channelId) => agent.archived.has(channelId),
    });
    await scheduler.tick(channel);
    await until(() => startedTest, "the test is running");
    const workThread = runOf(channel, "3900").threadTaskId ?? "";
    await scheduler.stopChannel(channel);
    assert.ok(agent.stopped.includes(workThread), "the work thread is stopped by the delete");
    assert.equal(aborted, true, "the running test is aborted by the delete");
    agent.archived.add(channel);
    await scheduler.tick(channel);
    assert.equal(
      runsOf(channel, ["opening", "running", "review", "waiting"]).length,
      0,
      "nothing starts after the delete",
    );
    release();
    await new Promise((resolve) => setTimeout(resolve, 200));
    assert.equal(runOf(channel, "3900").state, "dropped");
    assert.equal(runOf(channel, "3900").testStatus, null, "a late test result is not recorded");
    scheduler.dispose();
  },
]);

scenarios.push([
  "37 auto accept on: a plan's tasks start in order with no click and stop at waiting; off: nothing starts",
  async () => {
    const on = "chan-auto-on";
    project(on, ["lead", "bot2"]);
    board.byChannel.set(on, [item(4000, "Auto goal", { goal: true })]);
    board.autoAccept.add(on);
    const scheduler = makeScheduler();
    scheduler.route(on, "4000");
    await until(() => board.plannedCalls.some((call) => call.channelId === on), "the plan is saved");
    await until(() => stateOf(on, "4001") === "waiting", "the first planned task waits for review");
    assert.equal(runsOf(on, ["landed"]).length, 0, "auto accept does not land anything");
    assert.equal(
      runsOf(on, ["opening", "running", "review", "waiting"]).length,
      1,
      "the second task waits for the first",
    );
    assert.ok(board.lastNote("4002")?.startsWith("Waits for task 4001"), "the second task names the first");
    scheduler.dispose();

    const off = "chan-auto-off";
    project(off, ["lead", "bot2"]);
    board.byChannel.set(off, [item(4100, "Manual goal", { goal: true })]);
    const quiet = makeScheduler();
    quiet.route(off, "4100");
    await until(
      () => board.plannedCalls.some((call) => call.channelId === off),
      "the plan is saved for the off channel",
    );
    await quiet.tick(off);
    assert.equal(runsOf(off, ["opening", "running", "review", "waiting"]).length, 0, "off: nothing starts");
    assert.ok(
      board
        .items(off)
        .filter((entry) => !entry.goal)
        .every((entry) => entry.approvedAt === null),
    );
    quiet.dispose();
  },
]);

scenarios.push([
  "37b after the time without a person nothing starts; only a task that stopped by itself counts as stalled",
  async () => {
    const channel = "chan-autopilot";
    project(channel, ["bot"]);
    board.byChannel.set(channel, [item(4150, "Overnight", {})]);
    store.setPlan(channel, "4150", "light", [], []);
    let open = false;
    const core = projectGit({ launch, dataRoot: join(root, "project-tasks") });
    const scheduler = createProjectScheduler({
      store,
      git: core,
      agent,
      board,
      confine: (target) => target,
      scratchFolder: () => root,
      channelRules: () => "",
      documents: () => [],
      documentsFolder: (channelId) => join(root, "documents", channelId),
      mayStart: () => open,
    });
    await scheduler.tick(channel);
    assert.equal(store.latestRun(channel, "4150"), null, "nothing starts after the end");
    open = true;
    agent.holdTitles.add("Overnight");
    await scheduler.tick(channel);
    const run = runOf(channel, "4150");
    assert.equal(run.state, "running");
    await scheduler.stop(run.runId);
    assert.equal(stateOf(channel, "4150"), "waiting");
    assert.deepEqual(scheduler.stalledRuns(channel), [], "a task a person stopped is left alone");
    const add = db.prepare(
      `INSERT INTO slpc_work_items(id, type, title, state, channel_id, approved_at, approved_by, created_at, updated_at)
       VALUES (?, 'Task', 'Task', ?, ?, 'then', ?, 'then', 'then')`,
    );
    add.run(4150, "Active", channel, "BrewBot");
    add.run(4151, "Accepted", channel, "BrewBot");
    add.run(4152, "Accepted", channel, "you");
    add.run(4153, "Closed", channel, "BrewBot");
    add.run(4154, "Accepted", "chan-moved-head", "BrewBot");
    store.returnUnstarted(channel, "BrewBot");
    assert.deepEqual(
      db
        .prepare("SELECT id FROM slpc_work_items WHERE approved_at IS NULL AND id BETWEEN 4150 AND 4154")
        .all()
        .map((entry) => entry.id),
      [4151],
      "only a task that BrewBot approved and that never started waits for approval again",
    );
    scheduler.dispose();
  },
]);

scenarios.push([
  "38 stop aborts the running test; a test still held by a stop does not start a review after resume",
  async () => {
    const channel = "chan-stop-abort";
    project(channel, ["bot"], { testCommand: "slow" });
    board.byChannel.set(channel, [item(4200, "Slow test abort", {})]);
    store.setPlan(channel, "4200", "light", [], []);
    let started = false;
    let aborted = false;
    let release = (): void => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const core = projectGit({ launch, dataRoot: join(root, "project-tasks") });
    const scheduler = createProjectScheduler({
      store,
      git: {
        ...core,
        testTask: (_task, _command, _confine, signal) =>
          Effect.promise(async () => {
            started = true;
            signal?.addEventListener("abort", () => {
              aborted = true;
            });
            await gate;
            return { status: "passed" as const };
          }),
      },
      agent,
      board,
      confine: confineTestTarget,
      scratchFolder: (channelId) => join(root, "plan", channelId),
      documents: () => [],
      documentsFolder: (channelId) => join(root, "documents", channelId),
      channelRules: () => "",
      report: (error) => errors.push(error instanceof Error ? error.message : String(error)),
      newId: () => randomUUID(),
      isArchived: (channelId) => agent.archived.has(channelId),
    });
    await scheduler.tick(channel);
    await until(() => started, "the test is running");
    const run = runOf(channel, "4200");
    await scheduler.stop(run.runId);
    assert.equal(aborted, true, "stop aborts the running test");

    agent.holdTitles.add("Slow test abort");
    await scheduler.resume(runOf(channel, "4200"), "again");
    await until(() => stateOf(channel, "4200") === "running", "the worker works again");
    release();
    await new Promise((resolve) => setTimeout(resolve, 200));
    const reviews = agent.opened.filter((thread) => thread.itemId === "4200" && thread.title.startsWith("Review:"));
    assert.equal(reviews.length, 0, "a late result of the stopped test starts no review");
    agent.release();
    scheduler.dispose();
  },
]);

scenarios.push([
  "39 a repeated turn end while the tests run does not discard the test result",
  async () => {
    const channel = "chan-dup-turn-end";
    project(channel, ["bot"], { testCommand: "slow" });
    board.byChannel.set(channel, [item(4300, "Duplicate end", {})]);
    store.setPlan(channel, "4300", "light", [], []);
    let started = false;
    let release = (): void => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const core = projectGit({ launch, dataRoot: join(root, "project-tasks") });
    const scheduler = createProjectScheduler({
      store,
      git: {
        ...core,
        testTask: () =>
          Effect.promise(async () => {
            started = true;
            await gate;
            return { status: "passed" as const };
          }),
      },
      agent,
      board,
      confine: confineTestTarget,
      scratchFolder: (channelId) => join(root, "plan", channelId),
      documents: () => [],
      documentsFolder: (channelId) => join(root, "documents", channelId),
      channelRules: () => "",
      report: (error) => errors.push(error instanceof Error ? error.message : String(error)),
      newId: () => randomUUID(),
      isArchived: (channelId) => agent.archived.has(channelId),
    });
    await scheduler.tick(channel);
    await until(() => started, "the test is running");
    const run = runOf(channel, "4300");
    for (const listener of agent.listeners)
      listener({ agentId: run.agentId, taskId: run.threadTaskId ?? "", turnId: "duplicate-end", outcome: "completed" });
    release();
    await until(() => stateOf(channel, "4300") === "waiting", "the run waits after the test");
    assert.equal(runOf(channel, "4300").testStatus, "passed", "the result survives the repeated end");
    scheduler.dispose();
  },
]);

for (const [name, run] of scenarios) {
  agent.holdTitles.clear();
  await run();
  process.stdout.write(`ok - ${name}\n`);
}

scenarios.push([
  "every prompt carries the channel rules, and the limits line comes first",
  async () => {
    const rules = "Always write tests first";
    const built = [
      reworkPrompt("Fix it.", 2, 3, rules),
      resumePrompt("Try again.", rules),
      continuePrompt(rules),
      conflictPrompt(["a.ts"], "", rules),
      reviewPrompt({ title: "Add login", criteria: ["Login works."], branch: "b", mainBranch: "main", rules }),
      planPrompt({
        goalTitle: "Goal",
        goalDescription: "Do it.",
        members: [],
        projectPath: "/p",
        rules,
        doneWhen: null,
        message: "",
      }),
    ];
    const block = `Channel rules from the person. Follow them. The limits that BrewBot gives in this message always win over them:\n${rules}`;
    for (const prompt of built) assert.ok(prompt.includes(block), "a prompt is missing the rules block");
    assert.ok(
      !reviewPrompt({ title: "T", criteria: [], branch: "b", mainBranch: "main", rules: "" }).includes("Channel rules"),
      "no rules block when the channel has none",
    );
  },
]);

await new Promise((resolve) => setTimeout(resolve, 300));
assert.deepEqual(errors, [], "no error was swallowed by the scheduler");
for (const row of store.list())
  for (const thread of agent.opened) {
    const rel = relative(row.rootPath, thread.workspacePath);
    assert.ok(rel.startsWith("..") || isAbsolute(rel), `thread ${thread.title} is not inside the project folder`);
  }
db.close();
rmSync(root, { recursive: true, force: true });
process.stdout.write(`all ${scenarios.length} scenarios passed\n`);
