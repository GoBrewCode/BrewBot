// E2E: the running limit of each factory (SLPC channel) and its queue (#65, R-MLT-01, R-MLT-02, R-MLT-04).
// Drives the real SLPC board on a real BrewBot database and the real settings file. A scripted group
// port stands in for the channel service, because no provider is signed in and no agent turn runs.
// Run: bun scripts/e2e/skills/slpc-running-limit-e2e.ts
// Report: .brewbot-build/slpc-running-limit-e2e/report.json
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { isSlpcBoardSettings, type SlpcConcurrency, type SlpcWorkItem } from "@brewbot/contracts/ipc";
import { Effect } from "effect";
import { BrewBotDatabase } from "../../../src/backend/brewbot-database";
import { runCauseEffect } from "../../../src/backend/effect-boundary";
import { createSlpcBoard, type SlpcBoardHandle } from "../../../src/backend/slpc-board/slpc-board";
import type {
  SlpcGroup,
  SlpcGroupNote,
  SlpcGroupPort,
  SlpcGroupRequest,
  SlpcGroupTask,
} from "../../../src/backend/slpc-board/slpc-group-port";
import {
  createSlpcBoardPreferenceStore,
  slpcBoardSettingsStore,
} from "../../../src/main/preferences/slpc-board-preference-store";

const OUT = resolve(import.meta.dirname, "../../../.brewbot-build/slpc-running-limit-e2e");
const FACTORY_A = "factory-a";
const FACTORY_B = "factory-b";
const MEMBERS = ["bot-lead", "bot-peer", "bot-qc", "bot-sup"] as const;

interface ScriptedTask {
  id: string;
  channelId: string;
  state: SlpcGroupTask["state"];
  answer: string | null;
  requestMessageId: string;
  recipient: string | null;
}

/** Opens a task for each request, as the channel service does, and lets the script end it. */
class ScriptedGroups implements SlpcGroupPort {
  readonly tasks_ = new Map<string, ScriptedTask>();
  readonly opened = new Map<string, string>();
  readonly groups = new Map<string, SlpcGroup>();
  #next = 1;

  group(channelId: string) {
    return this.groups.get(channelId) ?? null;
  }
  taskForRequest(channelId: string, requestMessageId: string) {
    const task = [...this.tasks_.values()].find(
      (entry) => entry.channelId === channelId && entry.requestMessageId === requestMessageId,
    );
    return task ? { id: task.id, state: task.state, error: null } : null;
  }
  task(channelId: string, taskId: string) {
    const task = this.tasks_.get(taskId);
    return task && task.channelId === channelId ? { id: task.id, state: task.state, error: null } : null;
  }
  interruptedTask() {
    return null;
  }
  turns() {
    return [];
  }
  tasks(channelId: string) {
    return new Map(
      [...this.tasks_.values()]
        .filter((task) => task.channelId === channelId)
        .map((task) => [task.id, { id: task.id, state: task.state, error: null }]),
    );
  }
  answer(_channelId: string, taskId: string) {
    return this.tasks_.get(taskId)?.answer ?? null;
  }
  open(channelId: string, request: SlpcGroupRequest) {
    if (!this.opened.has(request.operationId)) {
      const id = `task-${this.#next++}`;
      this.opened.set(request.operationId, id);
      this.tasks_.set(id, {
        id,
        channelId,
        state: "running",
        answer: null,
        requestMessageId: request.requestMessageId,
        recipient: request.recipientAgentId,
      });
    }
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
  tag(agentId: string) {
    return `@${agentId}`;
  }
  personName() {
    return "you";
  }
  resultAfterPerson() {
    return null;
  }
  note(_channelId: string, _note: SlpcGroupNote) {
    return Effect.void;
  }
  finish(taskId: string): void {
    const task = this.tasks_.get(taskId);
    assert.ok(task, `No task ${taskId}.`);
    task.state = "completed";
    task.answer = "Done.";
  }
}

interface Step {
  name: string;
  passed: boolean;
  detail?: unknown;
  error?: string;
}

const report: { passed: boolean; unverified: string[]; steps: Step[] } = {
  passed: false,
  unverified: [
    "Channel service: a scripted group port opens and ends the tasks; no agent turn runs.",
    "Screen: the factory switch and the queue on screen come in the UI change of #65.",
  ],
  steps: [],
};

async function step<T>(name: string, run: () => Promise<T>): Promise<T> {
  process.stdout.write(`- ${name}\n`);
  try {
    const value = await run();
    report.steps.push({ name, passed: true, detail: value });
    return value;
  } catch (error) {
    report.steps.push({ name, passed: false, error: error instanceof Error ? error.message : String(error) });
    throw error;
  }
}

const root = await mkdtemp(join(tmpdir(), "openbot-slpc-running-limit-"));
const settingsFile = join(root, "brewbot-slpc-board-v1.json");
const database = new BrewBotDatabase(join(root, "user-data"));
const groups = new ScriptedGroups();
let board: SlpcBoardHandle | null = null;

function current(): SlpcBoardHandle {
  assert.ok(board, "The board is not open.");
  return board;
}

function addFactory(channelId: string): void {
  database.connection
    .prepare("INSERT INTO projection_channels (channel_id, channel_json) VALUES (?, ?)")
    .run(channelId, JSON.stringify({ channelId, members: MEMBERS.map((agentId) => ({ agentId })) }));
  groups.groups.set(channelId, {
    id: channelId,
    name: channelId,
    leadAgentId: "bot-lead",
    members: MEMBERS.map((agentId) => ({ agentId, name: agentId })),
    archived: false,
  });
}

const run = <A, E>(effect: Effect.Effect<A, E>) => Effect.runPromise(effect);

async function item(id: number): Promise<SlpcWorkItem> {
  const detail = await run(current().item(id));
  assert.ok(detail, `No item ${id}.`);
  return detail.item;
}

/** The Lead makes one Task in a factory, and a person approves it. */
async function approvedTask(channelId: string, title: string): Promise<number> {
  const created = await run(
    current().applyAsAgent(
      { kind: "create", type: "Task", title },
      { agentId: "bot-lead", name: "bot-lead", channelId },
    ),
  );
  const id = created.itemId;
  assert.ok(id, "No item id.");
  const { updatedAt } = await item(id);
  const result = await run(current().approve({ channelId, items: [{ itemId: id, updatedAt }] }, "you"));
  assert.equal(result.items[0]?.approved, true, `Approval failed: ${result.items[0]?.error}`);
  return id;
}

/** Counts, without the board, the items of a factory that are Active with an open task. */
async function openTasks(channelId: string, ids: readonly number[]) {
  let count = 0;
  for (const id of ids) {
    const entry = await item(id);
    const task = entry.rootTaskId === null ? null : groups.task(channelId, entry.rootTaskId);
    if (entry.state === "Active" && (task?.state === "running" || task?.state === "queued")) count += 1;
  }
  return count;
}

const concurrency = (channelId: string): Promise<SlpcConcurrency> => run(current().concurrency(channelId));

try {
  await runCauseEffect(database.initialize());
  const preference = createSlpcBoardPreferenceStore(settingsFile);
  await run(preference.load());
  board = await run(
    createSlpcBoard({
      database,
      changed: () => {},
      settings: slpcBoardSettingsStore(preference),
      group: groups,
      onError: (error) => {
        throw error;
      },
    }),
  );
  addFactory(FACTORY_A);
  addFactory(FACTORY_B);
  for (const channelId of [FACTORY_A, FACTORY_B]) {
    for (const [agentId, role] of [
      ["bot-lead", "lead"],
      ["bot-peer", "peer"],
      ["bot-qc", "qc"],
      ["bot-sup", "supervisor"],
    ] as const) {
      await run(current().setRole({ channelId, agentId, role }));
    }
  }
  await run(current().setSettings({ enabled: true, runningLimits: { [FACTORY_A]: 2 } }));

  const aIds: number[] = [];
  await step("R-MLT-02 factory A has limit 2: 4 approved tasks, 2 start and 2 wait in the queue", async () => {
    for (let index = 1; index <= 4; index += 1) aIds.push(await approvedTask(FACTORY_A, `A task ${index}`));
    const state = await concurrency(FACTORY_A);
    assert.equal(state.limit, 2);
    assert.equal(state.running, 2);
    assert.equal(await openTasks(FACTORY_A, aIds), 2, "More than 2 tasks run.");
    assert.deepEqual(
      state.queue.map((entry) => [entry.itemId, entry.position, entry.reason]),
      [
        [aIds[2], 1, "runningLimit"],
        [aIds[3], 2, "runningLimit"],
      ],
    );
    for (const id of [aIds[2], aIds[3]]) {
      const waiting = await item(id ?? 0);
      assert.equal(waiting.rootTaskId, null, "A queued item has a task.");
      assert.notEqual(waiting.state, "Active");
      const notes = (await run(current().item(id ?? 0)))?.activity.filter((entry) =>
        entry.detail.startsWith("queued: "),
      );
      assert.equal(notes?.length, 1, "The queue reason is not noted exactly once.");
    }
    await run(current().reconcile(FACTORY_A));
    const again = await concurrency(FACTORY_A);
    assert.equal(again.running, 2, "A second pass started queued work.");
    return state;
  });

  await step("R-MLT-01 factory B has no limit: its work starts at once and factory A stays as it was", async () => {
    const bIds: number[] = [];
    for (let index = 1; index <= 3; index += 1) bIds.push(await approvedTask(FACTORY_B, `B task ${index}`));
    const b = await concurrency(FACTORY_B);
    const a = await concurrency(FACTORY_A);
    assert.deepEqual(b, { running: 3, limit: null, queue: [] });
    assert.equal(a.running, 2);
    assert.deepEqual(
      a.queue.map((entry) => entry.itemId),
      [aIds[2], aIds[3]],
    );
    await run(current().setSettings({ enabled: true, runningLimits: { [FACTORY_A]: 2, [FACTORY_B]: 3 } }));
    const fourth = await approvedTask(FACTORY_B, "B task 4");
    const limited = await concurrency(FACTORY_B);
    assert.equal(limited.running, 3, "Factory B went over its own limit.");
    assert.deepEqual(
      limited.queue.map((entry) => entry.itemId),
      [fourth],
    );
    assert.deepEqual(
      (await concurrency(FACTORY_A)).queue.map((entry) => entry.itemId),
      [aIds[2], aIds[3]],
    );
    return { a, b, limited };
  });

  await step(
    "R-MLT-04 each finished task frees one place, in approval order, and the limit is never passed",
    async () => {
      const order: number[] = [];
      let highest = 0;
      for (let round = 0; round < 4; round += 1) {
        const running = [];
        for (const id of aIds) {
          const entry = await item(id);
          if (entry.state === "Active" && entry.rootTaskId !== null) running.push(entry);
        }
        const next = running[0];
        assert.ok(next?.rootTaskId, `Round ${round}: no running task to finish.`);
        groups.finish(next.rootTaskId);
        await run(current().reconcile(FACTORY_A));
        const state = await concurrency(FACTORY_A);
        const counted = await openTasks(FACTORY_A, aIds);
        highest = Math.max(highest, counted, state.running);
        assert.ok(counted <= 2, `Round ${round}: ${counted} tasks run with limit 2.`);
        for (const id of aIds) {
          if (!order.includes(id) && (await item(id)).rootTaskId !== null) order.push(id);
        }
      }
      assert.deepEqual(order, aIds, "The queue did not start in approval order.");
      const end = await concurrency(FACTORY_A);
      assert.deepEqual(end.queue, []);
      return { startOrder: order, highestRunning: highest, end };
    },
  );

  await step("R-MLT-02 a higher limit starts queued work at once", async () => {
    const waiting = [await approvedTask(FACTORY_A, "A task 5"), await approvedTask(FACTORY_A, "A task 6")];
    await run(current().setSettings({ enabled: true, runningLimits: { [FACTORY_B]: 3 } }));
    const state = await concurrency(FACTORY_A);
    assert.equal(state.limit, null);
    assert.deepEqual(state.queue, []);
    for (const id of waiting) assert.equal((await item(id)).state, "Active");
    return state;
  });

  await step("settings: the limits are saved in the settings file and out-of-range limits are refused", async () => {
    const reread = createSlpcBoardPreferenceStore(settingsFile);
    await run(reread.load());
    assert.deepEqual(reread.get().runningLimits, { [FACTORY_B]: 3 });
    const refused = [0, 51, 1.5, -1, "2"].filter(
      (limit) => !isSlpcBoardSettings({ enabled: true, runningLimits: { [FACTORY_A]: limit } }),
    );
    assert.equal(refused.length, 5);
    assert.ok(isSlpcBoardSettings({ enabled: true, runningLimits: { [FACTORY_A]: 50 } }));
    return { saved: reread.get().runningLimits, refused };
  });

  report.passed = true;
} finally {
  if (board) await run(board.close()).catch(() => undefined);
  database.close();
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, "report.json"), `${JSON.stringify(report, null, 2)}\n`);
  await rm(root, { recursive: true, force: true });
  process.stdout.write(`${report.passed ? "passed" : "FAILED"}: ${join(OUT, "report.json")}\n`);
}
