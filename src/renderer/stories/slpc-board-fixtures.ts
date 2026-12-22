import type { SlpcState, SlpcWorkItem } from "@brewbot/contracts/ipc";
import type { SlpcBoardAgent } from "@brewbot/ui/features/slpc-board/slpc-board-model";
import { STORY_AGENTS } from "./fixtures";

export const SLPC_STORY_AGENTS: readonly SlpcBoardAgent[] = STORY_AGENTS.slice(0, 2);

function demoItem(
  id: number,
  fields: Pick<SlpcWorkItem, "type" | "title" | "state"> & Partial<SlpcWorkItem>,
): SlpcWorkItem {
  return {
    id,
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
    channelId: null,
    rootTaskId: null,
    approvedAt: null,
    approvedBy: null,
    goal: false,
    taskOutcome: null,
    qcTaskId: null,
    createdAt: "2026-12-01T09:00:00.000Z",
    updatedAt: "2026-12-02T09:00:00.000Z",
    ...fields,
  };
}

export const SLPC_DEMO_ITEMS: readonly SlpcWorkItem[] = [
  demoItem(1, { type: "Epic", title: "Epic demo", state: "Active", assigneeAgentId: SLPC_STORY_AGENTS[0]?.id ?? null }),
  demoItem(2, { type: "Task", title: "Task demo", state: "New", parentId: 1 }),
  demoItem(3, { type: "Bug", title: "Bug demo", state: "Resolved", parentId: 1, severity: "Low" }),
];

export const SLPC_DEMO_COUNTS: Record<SlpcState, number> = {
  New: 1,
  Accepted: 0,
  Active: 1,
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
