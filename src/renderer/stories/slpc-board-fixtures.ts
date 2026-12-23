import type { SlpcListItem, SlpcState, SlpcWorkItem } from "@brewbot/contracts/ipc";
import type { SlpcBoardAgent, SlpcGroupChoice } from "@brewbot/ui/features/slpc-board/slpc-board-model";
import { allowedNextStates } from "../../backend/slpc-board/slpc-rules";
import { STORY_AGENTS } from "./fixtures";

export const SLPC_STORY_AGENTS: readonly SlpcBoardAgent[] = STORY_AGENTS.slice(0, 2);

export const SLPC_STORY_GROUPS: readonly SlpcGroupChoice[] = [
  { id: "demo-group-a", name: "Demo group" },
  { id: "demo-group-b", name: "Second demo group" },
];

function demoItem(
  id: number,
  fields: Pick<SlpcWorkItem, "type" | "title" | "state"> & Partial<SlpcWorkItem>,
): SlpcListItem {
  return {
    id,
    childTotal: 0,
    childDone: 0,
    allowedNextStates: allowedNextStates(fields.type, fields.state),
    description: "",
    acceptanceCriteria: "",
    priority: "P2",
    severity: null,
    parentId: null,
    assigneeAgentId: null,
    assigneeLabel: null,
    worktreePath: null,
    worktreeBranch: null,
    specPath: null,
    channelId: "demo-group-a",
    rootTaskId: null,
    approvedAt: "2026-12-02T09:00:00.000Z",
    approvedBy: "Demo person",
    goal: false,
    taskOutcome: null,
    qcTaskId: null,
    createdAt: "2026-12-01T09:00:00.000Z",
    updatedAt: "2026-12-02T09:00:00.000Z",
    ...fields,
  };
}

export const SLPC_FAILED_ITEM: SlpcListItem = demoItem(4, {
  type: "Task",
  title: "Task demo that failed",
  state: "Active",
  parentId: 1,
  taskOutcome: "failed",
  assigneeLabel: "Outside tester",
});

export const SLPC_DEMO_ITEMS: readonly SlpcListItem[] = [
  demoItem(1, {
    type: "Epic",
    title: "Epic demo",
    state: "Active",
    goal: true,
    assigneeAgentId: SLPC_STORY_AGENTS[0]?.id ?? null,
  }),
  demoItem(2, { type: "Task", title: "Task demo", state: "New", parentId: 1, approvedAt: null }),
  demoItem(3, { type: "Bug", title: "Bug demo", state: "Resolved", parentId: 1, severity: "Low" }),
  SLPC_FAILED_ITEM,
];

export const SLPC_MANY_ITEMS: readonly SlpcListItem[] = Array.from({ length: 100 }, (_, index) =>
  demoItem(index + 1, {
    type: "Task",
    title: `Demo task ${index + 1}`,
    state: index % 2 === 0 ? "New" : "Active",
    parentId: index === 0 ? null : 1,
    approvedAt: index % 3 === 0 ? null : "2026-12-02T09:00:00.000Z",
    assigneeAgentId: SLPC_STORY_AGENTS[index % SLPC_STORY_AGENTS.length]?.id ?? null,
  }),
);

export const SLPC_PENDING_ITEMS: readonly SlpcListItem[] = [
  demoItem(11, {
    type: "Task",
    title: "Write the login form",
    state: "New",
    parentId: 1,
    approvedAt: null,
    acceptanceCriteria: "The form submits and shows errors.",
    assigneeAgentId: SLPC_STORY_AGENTS[0]?.id ?? null,
  }),
  demoItem(12, {
    type: "Testcase",
    title: "Test the login form",
    state: "New",
    parentId: 1,
    approvedAt: null,
    assigneeLabel: "Outside tester",
  }),
];

export const SLPC_DEMO_COUNTS: Record<SlpcState, number> = {
  New: 2,
  Accepted: 0,
  Active: 2,
  Resolved: 1,
  Closed: 0,
  Blocked: 0,
  Removed: 0,
};

export const SLPC_EMPTY_COUNTS: Record<SlpcState, number> = {
  New: 0,
  Accepted: 0,
  Active: 0,
  Resolved: 0,
  Closed: 0,
  Blocked: 0,
  Removed: 0,
};
