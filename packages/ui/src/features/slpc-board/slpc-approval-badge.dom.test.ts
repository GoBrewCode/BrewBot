import type { SlpcWorkItem } from "@brewbot/contracts/ipc";
import { describe, expect, it } from "vitest";
import { awaitsApproval } from "./slpc-board-model";

const WAITING: SlpcWorkItem = {
  id: 1,
  type: "Task",
  title: "Task demo",
  description: "",
  acceptanceCriteria: "",
  state: "New",
  priority: "P2",
  severity: null,
  parentId: null,
  assigneeAgentId: null,
  assigneeLabel: null,
  worktreePath: null,
  worktreeBranch: null,
  specPath: null,
  channelId: "group-1",
  rootTaskId: null,
  approvedAt: null,
  approvedBy: null,
  goal: false,
  taskOutcome: null,
  qcTaskId: null,
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-01T00:00:00.000Z",
};

describe("R-SW-19 the Plan to approve badge", () => {
  it("R-SW-19 shows only for an open group item that no person approved, the same rule as the count", () => {
    expect(awaitsApproval(WAITING)).toBe(true);
    expect(awaitsApproval({ ...WAITING, state: "Closed" })).toBe(false);
    expect(awaitsApproval({ ...WAITING, channelId: null })).toBe(false);
    expect(awaitsApproval({ ...WAITING, goal: true })).toBe(false);
    expect(awaitsApproval({ ...WAITING, approvedAt: "2026-12-02T00:00:00.000Z" })).toBe(false);
  });
});
