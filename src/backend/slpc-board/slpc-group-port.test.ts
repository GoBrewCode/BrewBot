// @vitest-environment node
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AgentSummary, ChannelDraft } from "@brewbot/contracts/ipc";
import { Effect } from "effect";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { BrewBotDatabase } from "../brewbot-database";
import { ChannelImages } from "../channels/channel-images";
import { type ChannelHooks, ChannelService } from "../channels/channel-service";
import { runCauseEffect } from "../effect-boundary";
import { MailboxStore } from "../mailbox/mailbox-store";
import { createSlpcBoard, type SlpcBoardHandle } from "./slpc-board";
import { slpcGroupPort } from "./slpc-group-port";
import { SlpcStore } from "./slpc-store";

const GROUP = "group-real";
const PERSON = { id: "you", name: "You" };

let root: string;
let database: BrewBotDatabase;
let channels: ChannelService;
let board: SlpcBoardHandle;

function agent(id: string): AgentSummary {
  return {
    id,
    provider: "codex",
    name: `name-${id}`,
    title: "Member",
    description: "",
    notifications: true,
    model: "gpt-5.6-luna",
    reasoningEffort: "medium",
    threadId: `thread-${id}`,
    workspacePath: `/tmp/${id}`,
    preview: "",
    updatedAt: "2026-12-23T10:00:00.000Z",
    avatarSeed: id,
    avatarHue: null,
    avatarUrl: null,
  };
}

const AGENTS = ["bot-lead", "bot-peer", "bot-qc"].map(agent);

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "slpc-group-port-"));
  database = new BrewBotDatabase(root);
  await runCauseEffect(database.initialize());
  const mailbox = new MailboxStore(root, join(root, "shared"), database);
  const hooks = {
    agents: () => AGENTS,
    generate: (() => Effect.die(new Error("no model in tests"))) satisfies ChannelHooks["generate"],
    schedule: () => {},
    interrupt: () => Effect.void,
    busy: () => false,
    changed: () => {},
    error: () => {},
  } satisfies ChannelHooks;
  channels = new ChannelService(database, mailbox, new ChannelImages(join(root, "images")), hooks);
  const draft: ChannelDraft = {
    name: "Real group",
    title: "Real group",
    instructions: "",
    members: AGENTS.map((entry) => ({ agentId: entry.id })),
    leadAgentId: "bot-lead",
  };
  await Effect.runPromise(
    channels.command({ type: "save", operationId: "create-real-group", channelId: GROUP, draft }, PERSON),
  );
  board = await Effect.runPromise(
    createSlpcBoard({
      database,
      changed: () => {},
      group: slpcGroupPort(channels, () => PERSON),
    }),
  );
  await Effect.runPromise(board.setSettings({ enabled: true }));
  await Effect.runPromise(board.setRole({ channelId: GROUP, agentId: "bot-lead", role: "lead" }));
  await Effect.runPromise(board.setRole({ channelId: GROUP, agentId: "bot-peer", role: "peer" }));
  await Effect.runPromise(board.setRole({ channelId: GROUP, agentId: "bot-qc", role: "qc" }));
});

afterEach(async () => {
  await Effect.runPromise(board.close());
  database.close();
  await rm(root, { recursive: true, force: true });
});

function pendingTask(title: string): number {
  const store = new SlpcStore(database.connection, () => "2026-12-23T10:00:00.000Z");
  return store.create({ type: "Task", title, acceptanceCriteria: "It runs", channelId: GROUP }, "you").id;
}

async function approve(id: number): Promise<void> {
  const item = await Effect.runPromise(board.item(id));
  await Effect.runPromise(
    board.approve({ channelId: GROUP, items: [{ itemId: id, updatedAt: item?.item.updatedAt ?? "" }] }, "you"),
  );
}

function realTasks() {
  return channels.store.tasks(GROUP).filter((task) => task.parentTaskId === null);
}

describe("R-SW-14 dispatch uses the real channel command", () => {
  it("R-SW-14 an approved item opens one root task owned by the assignee, and root_task_id names it", async () => {
    const id = pendingTask("Real dispatch");
    await approve(id);
    const detail = await Effect.runPromise(board.item(id));
    const tasks = realTasks();

    expect(tasks).toHaveLength(1);
    expect(tasks[0]?.ownerAgentId).toBe("bot-peer");
    expect(tasks[0]?.instruction).toContain(`#${id}`);
    expect(detail?.item.rootTaskId).toBe(tasks[0]?.id ?? null);
    expect(detail?.item.state).toBe("Active");
  });

  it("R-SW-14 pressing approve again on the real channel opens no second task", async () => {
    const id = pendingTask("Real twice");
    await approve(id);
    await approve(id);

    expect(realTasks()).toHaveLength(1);
  });

  it("R-SW-15 a task that completes in the real channel moves the item to Resolved with its outcome", async () => {
    const id = pendingTask("Real result");
    await approve(id);
    const task = realTasks()[0];
    if (!task) throw new Error("no task");
    channels.store.update(channels.store.get(GROUP), { tasks: [{ ...task, state: "completed" }] }, "finish-real-task");
    await Effect.runPromise(board.reconcile(GROUP));
    const detail = await Effect.runPromise(board.item(id));

    expect(detail?.item.state).toBe("Resolved");
    expect(detail?.item.taskOutcome).toBe("completed");
  });

  it("R-SW-14 an edit after dispatch stops and cancels the real task", async () => {
    const id = pendingTask("Real edit");
    await approve(id);
    const task = realTasks()[0];
    if (!task) throw new Error("no task");
    await Effect.runPromise(board.apply({ kind: "update", itemId: id, title: "Real edit, changed" }, "you"));

    expect(realTasks().find((entry) => entry.id === task.id)?.state).toBe("cancelled");
    expect((await Effect.runPromise(board.item(id)))?.item.rootTaskId).toBeNull();
  });
});

describe("a person replies to the step of a work item", () => {
  it("continues the same real task, and the item follows it to Resolved", async () => {
    const id = pendingTask("Real reply");
    await approve(id);
    const task = realTasks()[0];
    if (!task) throw new Error("no task");
    const step = task.requestMessageId;
    channels.store.update(channels.store.get(GROUP), { tasks: [{ ...task, state: "completed" }] }, "finish-first");
    await Effect.runPromise(board.reconcile(GROUP));
    await Effect.runPromise(
      channels.command(
        {
          type: "send",
          operationId: "reply-in-thread",
          channelId: GROUP,
          text: "Use three dishes",
          recipientAgentId: null,
          replyToMessageId: step,
          attachmentDraftIds: [],
        },
        PERSON,
      ),
    );
    await Effect.runPromise(board.reconcile(GROUP));
    const again = channels.store.tasks(GROUP).find((entry) => entry.id === task.id);

    expect(again).toMatchObject({ state: "queued", ownerAgentId: "bot-peer" });
    expect(slpcGroupPort(channels, () => PERSON).taskForRequest(GROUP, step)?.id).toBe(task.id);
    expect((await Effect.runPromise(board.item(id)))?.item).toMatchObject({ state: "Active", rootTaskId: task.id });

    if (again)
      channels.store.update(channels.store.get(GROUP), { tasks: [{ ...again, state: "completed" }] }, "finish-again");
    await Effect.runPromise(board.reconcile(GROUP));
    expect((await Effect.runPromise(board.item(id)))?.item.state).toBe("Resolved");
  });
});

describe("R-RB-23 interruption of the real channel task", () => {
  async function dispatchedTask() {
    const id = pendingTask("Real interrupted");
    await approve(id);
    const task = realTasks()[0];
    if (!task) throw new Error("no task");
    return { id, task };
  }

  it("R-RB-23 a paused root task names the root as the interrupted task", async () => {
    const { id, task } = await dispatchedTask();
    channels.store.update(channels.store.get(GROUP), { tasks: [{ ...task, state: "paused" }] }, "pause-root");
    await Effect.runPromise(board.reconcile(GROUP));

    expect((await Effect.runPromise(board.item(id)))?.item.interruptedTaskId).toBe(task.id);
  });

  it("R-RB-23 a paused subtask names the subtask, and the root that still runs is not named", async () => {
    const { id, task } = await dispatchedTask();
    const child = {
      ...task,
      id: "child-paused",
      parentTaskId: task.id,
      state: "paused" as const,
      requestMessageId: "child-req",
    };
    channels.store.update(channels.store.get(GROUP), { tasks: [{ ...task, state: "running" }, child] }, "pause-child");
    await Effect.runPromise(board.reconcile(GROUP));

    expect((await Effect.runPromise(board.item(id)))?.item.interruptedTaskId).toBe("child-paused");
  });

  it("R-RB-23 an archived channel marks no item as interrupted", async () => {
    const { id, task } = await dispatchedTask();
    channels.store.update(channels.store.get(GROUP), { tasks: [{ ...task, state: "paused" }] }, "pause-archived");
    await Effect.runPromise(
      channels.command({ type: "archive", operationId: "archive-real-group", channelId: GROUP }, PERSON),
    );

    expect((await Effect.runPromise(board.item(id)))?.item.interruptedTaskId).toBeUndefined();
  });
});
