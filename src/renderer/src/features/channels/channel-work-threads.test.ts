import type { ChannelMessage, ChannelTask } from "@brewbot/contracts/ipc";
import { describe, expect, it } from "vitest";
import {
  channelReplyThread,
  channelWorkThreads,
  workThreadMatches,
  workThreadReplyTo,
  workThreadRowId,
} from "./channel-work-threads";

function task(id: string, requestMessageId: string, patch: Partial<ChannelTask> = {}): ChannelTask {
  return {
    id,
    channelId: "channel",
    parentTaskId: null,
    rootTaskId: id,
    ownerAgentId: "tomato",
    requestMessageId,
    instruction: "Do it",
    attachmentDraftIds: [],
    expectedResult: "",
    sourceMessageIds: [],
    dependencies: [],
    resources: [],
    state: "completed",
    revision: 1,
    assignmentCount: 1,
    error: null,
    ...patch,
  };
}

let sequence = 0;

function entry(
  id: string,
  authorId: string,
  taskId: string | null,
  patch: Partial<ChannelMessage["message"]> = {},
  name = authorId,
): ChannelMessage {
  sequence += 1;
  const person = authorId === "me" || authorId.startsWith("routine:");
  return {
    id,
    channelId: "channel",
    sequence,
    author: { kind: person ? "member" : "agent", id: authorId, name },
    taskId,
    superseded: false,
    message: {
      id,
      author: person ? "user" : "assistant",
      text: id,
      createdAt: "2026-12-24T04:00:00.000Z",
      status: "completed",
      ...patch,
    },
  };
}

const HARNESS = "routine:slpc";
const work = "slpc-dispatch:26:2026-12-24T04:00:00.000Z";
const qc = "slpc-qc:26:7";
const other = "slpc-dispatch:27:2026-12-24T04:00:00.000Z";

const tasks = [
  task("t1", work),
  task("t1-sub", "handoff", { parentTaskId: "t1", rootTaskId: "t1", ownerAgentId: "lead" }),
  task("t2", other, { state: "running" }),
  task("t3", qc, { ownerAgentId: "carrot", state: "running" }),
  task("t4", "question-1", { ownerAgentId: "lead" }),
];

const entries = [
  entry("hello", "me", null),
  entry(work, HARNESS, "t1", {}, "#26 Add the page"),
  entry("work-26", "tomato", "t1"),
  entry("sub-26", "lead", "t1-sub"),
  entry(other, HARNESS, "t2", {}, "#27 Open the PR"),
  entry("question-1", "me", "t4"),
  entry("answer-1", "lead", "t4"),
  entry(qc, HARNESS, "t3", {}, "QC #26 Add the page"),
  entry("verdict-26", "carrot", "t3"),
];

const ids = (list: readonly ChannelMessage[]) => list.map((item) => item.id);

describe("channel work threads", () => {
  it("keeps one row for each work item at its newest step, and the talk of people in the chat", () => {
    const { main, threads, itemOf } = channelWorkThreads(entries, tasks);

    expect(ids(main)).toEqual(["hello", workThreadRowId(27), "question-1", "answer-1", workThreadRowId(26)]);
    expect(ids(threads.get(26)?.entries ?? [])).toEqual([work, "work-26", "sub-26", qc, "verdict-26"]);
    expect(threads.get(26)).toMatchObject({
      title: "Add the page",
      steps: [
        { kind: "work", state: "completed", agentId: "tomato" },
        { kind: "qc", state: "running", agentId: "carrot" },
      ],
    });
    expect(itemOf("verdict-26")).toBe(26);
    expect(itemOf("answer-1")).toBeUndefined();
  });

  it("shows the threads and messages of one bot, and still what people wrote", () => {
    expect(ids(channelWorkThreads(entries, tasks, new Set(["carrot"])).main)).toEqual([
      "hello",
      "question-1",
      workThreadRowId(26),
    ]);
  });

  it("shows the threads and messages of all bots of one role", () => {
    expect(ids(channelWorkThreads(entries, tasks, new Set(["tomato", "lead"])).main)).toEqual([
      "hello",
      workThreadRowId(27),
      "question-1",
      "answer-1",
      workThreadRowId(26),
    ]);
    expect(ids(channelWorkThreads(entries, tasks, new Set()).main)).toEqual(["hello", "question-1"]);
  });

  it("keeps an open question of a bot in the chat, so a person sees it", () => {
    const questionPrompt = { requestId: "1", questions: [], resolution: null };
    const asked = entry("asks", "tomato", "t2", { questionPrompt });

    expect(ids(channelWorkThreads([...entries, asked], tasks, new Set(["carrot"])).main)).toContain("asks");
  });

  it("shows the round of a rework on its step and on the QC step after it", () => {
    const rework = "slpc-rework:26:9";
    const { threads } = channelWorkThreads(
      [entry(rework, HARNESS, "r"), entry(qc, HARNESS, "t3")],
      [task("r", rework, { instruction: "Title\nRework round 2 of 3: missing" }), ...tasks],
    );

    expect(threads.get(26)?.steps.map((step) => step.round)).toEqual([2, 2]);
  });

  it("finds the text of the messages in a thread, but not of its step requests or commentary", () => {
    const long = `${"Intro words. ".repeat(20)}The **Release  notes** are ready.`;
    const { threads } = channelWorkThreads(
      [
        entry(work, HARNESS, "t1", { text: "Write the release notes" }),
        entry("note", "tomato", "t1", { text: "release notes next", itemType: "commentary" }),
        entry("done", "tomato", "t1", { text: long }),
      ],
      tasks,
    );
    const thread = threads.get(26) ?? { entries: [], steps: [] };

    const found = workThreadMatches(thread, " release NOTES ");
    expect(found.map((match) => match.id)).toEqual(["done"]);
    expect(found[0]?.text).toMatch(/^….{0,24}Release notes are ready\.$/u);
    expect(workThreadMatches(thread, "absent")).toEqual([]);
    expect(workThreadMatches(thread, " ")).toEqual([]);
  });
});

describe("tags of a work item", () => {
  const step = "slpc-step:26:9";
  const done = "slpc-note:26:12";
  const tagged = [
    entry(work, HARNESS, "t1", {}, "#26 Add the page"),
    entry(step, "tomato", null),
    entry("chat", "me", null),
    entry(done, "harness", null),
  ];

  it("keeps a hand-off in the thread, and shows a notice in the chat with the row of its item above it", () => {
    const result = channelWorkThreads(tagged, tasks);
    expect(result.main.map((item) => item.id)).toEqual(["chat", workThreadRowId(26), done]);
    expect(result.threads.get(26)?.entries.map((item) => item.id)).toEqual([work, step]);
    expect(result.itemOf(step)).toBe(26);
  });

  it("shows a notice whose thread is not loaded as a normal message", () => {
    expect(channelWorkThreads([entry(done, "harness", null)], []).main.map((item) => item.id)).toEqual([done]);
  });
});

describe("a person writes to the bot of a work item", () => {
  const continued = [task("t1", "more", { state: "running", sourceMessageIds: [work, "more"] }), ...tasks.slice(1)];
  const start = [entry(work, HARNESS, "t1", {}, "#26 Add the page"), entry("work-26", "tomato", "t1")];

  it("keeps the thread when a person continues the task from the chat", () => {
    const { main, threads } = channelWorkThreads(
      [...start, entry("more", "me", "t1"), entry("again", "tomato", "t1")],
      continued,
    );

    expect(ids(main)).toEqual([workThreadRowId(26), "more"]);
    expect(ids(threads.get(26)?.entries ?? [])).toEqual([work, "work-26", "again"]);
    expect(threads.get(26)?.steps).toHaveLength(1);
  });

  it("shows a reply to a step in the thread, and not in the chat", () => {
    const { main, threads, itemOf } = channelWorkThreads(
      [...start, entry("more", "me", "t1", { replyToMessageId: work }), entry("again", "tomato", "t1")],
      continued,
    );

    expect(ids(main)).toEqual([workThreadRowId(26)]);
    expect(ids(threads.get(26)?.entries ?? [])).toEqual([work, "work-26", "more", "again"]);
    expect(itemOf("more")).toBe(26);
  });

  it("sends a reply to the step that runs, or else to the bot that does the work", () => {
    const step = (id: string, kind: "work" | "qc", state: "running" | "completed") => ({
      id,
      kind,
      state,
      agentId: null,
      round: null,
    });

    expect(workThreadReplyTo([step("a", "work", "completed"), step("b", "qc", "running")])).toBe("b");
    expect(workThreadReplyTo([step("a", "work", "completed"), step("b", "qc", "completed")])).toBe("a");
    expect(workThreadReplyTo([])).toBeNull();
  });
});

describe("thread of one message", () => {
  const ids = (entries: ChannelMessage[], tasks: ChannelTask[], rootId: string) =>
    channelReplyThread(entries, tasks, rootId).map((item) => item.id);

  it("keeps the replies, the answers to them and the work they hand on, and leaves the rest in the chat", () => {
    const tasks = [
      task("t1", "ask"),
      task("t2", "reply"),
      task("t3", "handed", { parentTaskId: "t2", rootTaskId: "t2" }),
    ];
    const entries = [
      entry("ask", "me", "t1"),
      entry("answer", "tomato", "t1"),
      entry("reply", "me", "t2", { replyToMessageId: "answer" }),
      entry("elsewhere", "me", null),
      entry("handed-answer", "potato", "t3"),
      entry("reply-answer", "tomato", "t2"),
    ];
    expect(ids(entries, tasks, "answer")).toEqual(["answer", "reply", "handed-answer", "reply-answer"]);
  });

  it("returns to the chat when the same task continues outside the thread", () => {
    const entries = [
      entry("answer", "tomato", "t1"),
      entry("reply", "me", "t1", { replyToMessageId: "answer" }),
      entry("in-thread", "tomato", "t1"),
      entry("continue", "me", "t1"),
      entry("in-chat", "tomato", "t1"),
    ];
    expect(ids(entries, [task("t1", "continue")], "answer")).toEqual(["answer", "reply", "in-thread"]);
  });
});
