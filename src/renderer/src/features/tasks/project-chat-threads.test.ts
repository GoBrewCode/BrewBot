import type { ChannelMessage, ChannelTask, SlpcListItem, SlpcState } from "@brewbot/contracts/ipc";
import { expect, it } from "vitest";
import { projectChatThreads } from "./project-chat-threads";

const AT = "2026-12-26T00:00:00.000Z";
const HARNESS = "routine:slpc";

function message(id: string, authorId: string, text: string, replyToMessageId?: string): ChannelMessage {
  const person = authorId !== "builder";
  return {
    id,
    channelId: "a",
    sequence: 1,
    author: { kind: person ? "member" : "agent", id: authorId, name: authorId },
    taskId: null,
    superseded: false,
    message: {
      id,
      author: person ? "user" : "assistant",
      text,
      createdAt: AT,
      status: "completed",
      ...(replyToMessageId ? { replyToMessageId } : {}),
    },
  };
}

const running: ChannelTask = {
  id: "t",
  channelId: "a",
  parentTaskId: null,
  rootTaskId: "t",
  ownerAgentId: "builder",
  requestMessageId: "slpc-dispatch:1:1",
  instruction: "",
  attachmentDraftIds: [],
  expectedResult: "",
  sourceMessageIds: [],
  dependencies: [],
  resources: [],
  state: "running",
  revision: 1,
  assignmentCount: 1,
  error: null,
};

const page = {
  messages: [
    message("slpc-dispatch:1:1", HARNESS, "Start"),
    message("root", "me", "Which file?"),
    message("answer", "builder", "This one", "root"),
    message("alone", "me", "No answer yet"),
  ],
  tasks: [running],
};

function items(state: SlpcState): SlpcListItem[] {
  return [
    {
      id: 1,
      type: "Task",
      title: "Import",
      description: "",
      acceptanceCriteria: "",
      state,
      priority: "P2",
      severity: null,
      parentId: null,
      assigneeAgentId: "builder",
      assigneeLabel: null,
      worktreePath: null,
      worktreeBranch: null,
      specPath: null,
      channelId: "a",
      rootTaskId: "t",
      approvedAt: AT,
      approvedBy: "you",
      goal: false,
      taskOutcome: null,
      qcTaskId: null,
      createdAt: AT,
      updatedAt: AT,
      childTotal: 0,
      childDone: 0,
      allowedNextStates: [],
    },
  ];
}

it("lists the open work threads and the reply threads of the group", () => {
  expect(projectChatThreads(page, items("Active"), ["root", "alone"])).toEqual([
    { messageId: "answer", title: "Which file?", agentId: "builder", working: false },
    { messageId: "slpc-dispatch:1:1", title: "#1 Import", agentId: "builder", working: true },
  ]);
});

it("leaves out the thread of a closed work item", () => {
  expect(projectChatThreads(page, items("Closed"), [])).toEqual([]);
});
