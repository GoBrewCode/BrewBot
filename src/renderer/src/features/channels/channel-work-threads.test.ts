import type { ChannelMessage, ChannelTask } from "@brewbot/contracts/ipc";
import { describe, expect, it } from "vitest";
import { channelWorkThreads, workThreadRowId } from "./channel-work-threads";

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
    expect(ids(channelWorkThreads(entries, tasks, "carrot").main)).toEqual([
      "hello",
      "question-1",
      workThreadRowId(26),
    ]);
  });

  it("keeps an open question of a bot in the chat, so a person sees it", () => {
    const questionPrompt = { requestId: "1", questions: [], resolution: null };
    const asked = entry("asks", "tomato", "t2", { questionPrompt });

    expect(ids(channelWorkThreads([...entries, asked], tasks, "carrot").main)).toContain("asks");
  });

  it("shows the round of a rework on its step and on the QC step after it", () => {
    const rework = "slpc-rework:26:9";
    const { threads } = channelWorkThreads(
      [entry(rework, HARNESS, "r"), entry(qc, HARNESS, "t3")],
      [task("r", rework, { instruction: "Title\nRework round 2 of 3: missing" }), ...tasks],
    );

    expect(threads.get(26)?.steps.map((step) => step.round)).toEqual([2, 2]);
  });
});
