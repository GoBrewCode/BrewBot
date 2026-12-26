import type { SlpcChange } from "@brewbot/contracts/ipc";
import type { SlpcRole, SlpcState, SlpcType, SlpcWorkItem } from "./slpc-schema";

export type SlpcRefusalCode =
  | "error.slpc.approval"
  | "error.slpc.notApproved"
  | "error.slpc.locked"
  | "error.slpc.role"
  | "error.slpc.notVerified"
  | "error.slpc.needsPerson";

export interface SlpcBotCaller {
  readonly agentId: string;
  readonly role: SlpcRole | null;
  readonly groupHasRoles: boolean;
}

export interface SlpcCloseGate {
  readonly qcMember: boolean;
  readonly passed: boolean;
}

export interface SlpcBotCheck {
  readonly caller: SlpcBotCaller;
  readonly action: SlpcChange;
  readonly item: SlpcWorkItem | null;
  readonly closeGate?: SlpcCloseGate;
}

const LOCKED_STATES: readonly SlpcState[] = ["Active", "Blocked", "Resolved"];
const CLOSE_ROLES: Readonly<Record<SlpcType, readonly SlpcRole[]>> = {
  Epic: ["supervisor", "lead"],
  Feature: ["supervisor", "lead"],
  "User Story": ["lead"],
  "Technical Story": ["lead"],
  Task: ["lead"],
  Bug: ["lead", "qc"],
  Testcase: ["lead", "qc"],
};
const CREATE_TYPES: Readonly<Record<SlpcRole, readonly SlpcType[]>> = {
  supervisor: ["Epic", "Feature", "User Story", "Technical Story", "Task", "Bug", "Testcase"],
  chief: ["Epic", "Feature"],
  lead: ["Epic", "Feature", "User Story", "Technical Story", "Task", "Bug", "Testcase"],
  peer: ["Bug"],
  qc: ["Bug", "Testcase"],
};

export function slpcBotRefusal({ caller, action, item, closeGate }: SlpcBotCheck): SlpcRefusalCode | null {
  if (action.kind === "intervention" && (action.type === "approval" || action.source === "human")) {
    return "error.slpc.approval";
  }
  if (action.kind === "verdict" && caller.role !== "qc") return "error.slpc.role";
  if (item !== null && item.channelId !== null) {
    if (action.kind === "transition" && action.state === "Active" && item.approvedAt === null) {
      return "error.slpc.notApproved";
    }
    if (isLockedFor(action, item)) return "error.slpc.locked";
    if (
      action.kind === "transition" &&
      action.state === "Active" &&
      item.state === "Blocked" &&
      item.taskOutcome !== null
    ) {
      return "error.slpc.needsPerson";
    }
  }
  if (!caller.groupHasRoles) return null;
  const refusal = roleRefusal(caller, action, item);
  if (refusal !== null) return refusal;
  if (action.kind === "transition" && action.state === "Closed" && closeGate?.qcMember && !closeGate.passed) {
    return "error.slpc.notVerified";
  }
  return null;
}

function isLockedFor(action: SlpcChange, item: SlpcWorkItem): boolean {
  if (
    !(action.kind === "update" ? isContentEdit(action, item) : action.kind === "assign" && isNewAssignee(action, item))
  ) {
    return false;
  }
  return item.goal || (item.rootTaskId !== null && LOCKED_STATES.includes(item.state));
}

function isContentEdit(action: Extract<SlpcChange, { kind: "update" }>, item: SlpcWorkItem): boolean {
  return (
    (action.title !== undefined && action.title !== item.title) ||
    (action.description !== undefined && action.description !== item.description) ||
    (action.acceptanceCriteria !== undefined && action.acceptanceCriteria !== item.acceptanceCriteria)
  );
}

function isNewAssignee(action: Extract<SlpcChange, { kind: "assign" }>, item: SlpcWorkItem): boolean {
  if (action.assignee === null) return item.assigneeAgentId !== null || item.assigneeLabel !== null;
  if ("agentId" in action.assignee) return action.assignee.agentId !== item.assigneeAgentId;
  return action.assignee.label !== item.assigneeLabel;
}

function roleRefusal(caller: SlpcBotCaller, action: SlpcChange, item: SlpcWorkItem | null): SlpcRefusalCode | null {
  const role = caller.role;
  if (role === null) return "error.slpc.role";
  const leads = role === "supervisor" || role === "lead";
  const own = item !== null && item.assigneeAgentId === caller.agentId;
  switch (action.kind) {
    case "create":
      return CREATE_TYPES[role].includes(action.type) ? null : "error.slpc.role";
    case "intake":
      return CREATE_TYPES[role].includes(action.workType) ? null : "error.slpc.role";
    case "update":
      if (item === null) return null;
      return leads || own ? null : "error.slpc.role";
    case "assign":
      if (item === null) return null;
      return leads ? null : "error.slpc.role";
    case "transition":
      if (item === null) return null;
      return transitionAllowed(role, action.state, item, own) ? null : "error.slpc.role";
    case "verdict":
      return role === "qc" && !own ? null : "error.slpc.role";
    case "intervention":
      if (action.type === "correction" || action.type === "escalation") return null;
      if (action.type === "override" && leads) return null;
      return "error.slpc.role";
  }
}

function transitionAllowed(role: SlpcRole, to: SlpcState, item: SlpcWorkItem, own: boolean): boolean {
  const leads = role === "supervisor" || role === "lead";
  if (to === "Accepted" || to === "Removed" || to === "New") return leads;
  if (to === "Active" || to === "Resolved" || to === "Blocked") return leads || own;
  if (to === "Closed") return CLOSE_ROLES[item.type].includes(role);
  return false;
}
