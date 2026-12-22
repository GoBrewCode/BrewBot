import {
  SLPC_LIMITS,
  type SlpcApproveEntry,
  type SlpcApproveResult,
  type SlpcChange,
  type SlpcEditFields,
  type SlpcInterventionSource,
  type SlpcInterventionType,
  type SlpcLane,
  type SlpcPriority,
  type SlpcRole,
  type SlpcSeverity,
  type SlpcState,
  type SlpcType,
  type SlpcWorkItem,
} from "@brewbot/contracts/ipc";
import type { AppTextKey } from "@brewbot/i18n";
import type { AgentProfile } from "../../data";

export type SlpcBoardAgent = Pick<
  AgentProfile,
  "id" | "name" | "avatarSeed" | "avatarHue" | "avatarColor" | "avatarUrl"
>;

export type SlpcBoardStatus = "loading" | "ready" | "error";

export interface SlpcGroupChoice {
  id: string;
  name: string;
}

/** Tone of a state badge. The view maps each tone to a badge variant. */
export type SlpcTone = "neutral" | "info" | "success" | "warning" | "danger" | "primary";

export const SLPC_PAGE_SIZE = 50;

/** What the list shows. `null` means the value is not filtered. */
export interface SlpcBoardFilter {
  state: SlpcState | null;
  type: SlpcType | null;
  role: SlpcRole | null;
  assigneeAgentId: string | null;
  channelId: string | null;
  parentId: number | null;
  approval: boolean;
  text: string;
}

export const EMPTY_SLPC_FILTER: SlpcBoardFilter = {
  state: null,
  type: null,
  role: null,
  assigneeAgentId: null,
  channelId: null,
  parentId: null,
  approval: false,
  text: "",
};

// Rule of the harness: Epic → supervisor; Feature, User Story, Technical Story → lead; Task → peer;
// Bug, Testcase → qc. Items carry no role on the wire, so the UI derives it from the type.
export const SLPC_ROLE_BY_TYPE = {
  Epic: "supervisor",
  Feature: "lead",
  "User Story": "lead",
  "Technical Story": "lead",
  Task: "peer",
  Bug: "qc",
  Testcase: "qc",
} as const satisfies Record<SlpcType, SlpcRole>;

export function slpcRoleOf(type: SlpcType): SlpcRole {
  return SLPC_ROLE_BY_TYPE[type];
}

export const TYPE_KEY = {
  Epic: "slpcBoard.type.epic",
  Feature: "slpcBoard.type.feature",
  "User Story": "slpcBoard.type.userStory",
  "Technical Story": "slpcBoard.type.technicalStory",
  Task: "slpcBoard.type.task",
  Bug: "slpcBoard.type.bug",
  Testcase: "slpcBoard.type.testcase",
} as const satisfies Record<SlpcType, AppTextKey>;

export const STATE_KEY = {
  New: "slpcBoard.state.new",
  Accepted: "slpcBoard.state.accepted",
  Active: "slpcBoard.state.active",
  Resolved: "slpcBoard.state.resolved",
  Closed: "slpcBoard.state.closed",
  Blocked: "slpcBoard.state.blocked",
  Removed: "slpcBoard.state.removed",
} as const satisfies Record<SlpcState, AppTextKey>;

export const ROLE_KEY = {
  supervisor: "slpcBoard.role.supervisor",
  lead: "slpcBoard.role.lead",
  peer: "slpcBoard.role.peer",
  qc: "slpcBoard.role.qc",
} as const satisfies Record<SlpcRole, AppTextKey>;

export const PRIORITY_KEY = {
  P0: "slpcBoard.priority.p0",
  P1: "slpcBoard.priority.p1",
  P2: "slpcBoard.priority.p2",
  P3: "slpcBoard.priority.p3",
} as const satisfies Record<SlpcPriority, AppTextKey>;

const STATE_TONE = {
  New: "neutral",
  Accepted: "primary",
  Active: "info",
  Resolved: "warning",
  Closed: "success",
  Blocked: "danger",
  Removed: "neutral",
} as const satisfies Record<SlpcState, SlpcTone>;

export function stateTone(state: SlpcState): SlpcTone {
  return STATE_TONE[state];
}

export function pageCount(total: number): number {
  return Math.max(1, Math.ceil(total / SLPC_PAGE_SIZE));
}

export function hasNextPage(total: number, page: number): boolean {
  return page * SLPC_PAGE_SIZE < total;
}

export function isFilterEmpty(filter: SlpcBoardFilter): boolean {
  return (
    filter.state === null &&
    filter.type === null &&
    filter.role === null &&
    filter.assigneeAgentId === null &&
    filter.channelId === null &&
    filter.parentId === null &&
    !filter.approval &&
    filter.text.trim() === ""
  );
}

export function needsAttention(item: SlpcWorkItem): boolean {
  return item.state === "Active" && (item.taskOutcome === "failed" || item.taskOutcome === "cancelled");
}

export function awaitsApproval(item: SlpcWorkItem): boolean {
  return item.approvedAt === null;
}

/** Maps a select value back to its option, or null for the "All" option (empty value). */
export function pickOption<T extends string>(options: readonly T[], value: string): T | null {
  return options.find((option) => option === value) ?? null;
}

// ---- detail sheet and dialogs (R-SB-11, R-SB-12) ----------------------------------------------

/** Editable fields of the detail sheet. Text fields are strings; an empty optional text means null. */
export interface SlpcDetailDraft {
  title: string;
  description: string;
  acceptanceCriteria: string;
  priority: SlpcPriority;
  severity: SlpcSeverity | null;
  parentId: number | null;
  worktreePath: string;
  worktreeBranch: string;
  specPath: string;
}

export function draftFromItem(item: SlpcWorkItem): SlpcDetailDraft {
  return {
    title: item.title,
    description: item.description,
    acceptanceCriteria: item.acceptanceCriteria,
    priority: item.priority,
    severity: item.severity,
    parentId: item.parentId,
    worktreePath: item.worktreePath ?? "",
    worktreeBranch: item.worktreeBranch ?? "",
    specPath: item.specPath ?? "",
  };
}

function nullableText(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

/** The title is required and bounded; the other fields have no minimum. */
export function canSaveDetail(draft: SlpcDetailDraft): boolean {
  const title = draft.title.trim();
  return title !== "" && title.length <= SLPC_LIMITS.title;
}

/** Builds an update with only the fields that differ from the item. Null when nothing changed. */
export function buildUpdateChange(before: SlpcWorkItem, draft: SlpcDetailDraft): SlpcChange | null {
  const patch: SlpcEditFields = {};
  const title = draft.title.trim();
  if (title !== before.title) patch.title = title;
  if (draft.description !== before.description) patch.description = draft.description.trim();
  if (draft.acceptanceCriteria !== before.acceptanceCriteria) {
    patch.acceptanceCriteria = draft.acceptanceCriteria.trim();
  }
  if (draft.priority !== before.priority) patch.priority = draft.priority;
  // Severity exists only on a Bug; the sheet hides the control for other types.
  if (before.type === "Bug" && draft.severity !== before.severity) patch.severity = draft.severity;
  if (draft.parentId !== before.parentId) patch.parentId = draft.parentId;
  if (nullableText(draft.worktreePath) !== before.worktreePath) patch.worktreePath = nullableText(draft.worktreePath);
  if (nullableText(draft.worktreeBranch) !== before.worktreeBranch) {
    patch.worktreeBranch = nullableText(draft.worktreeBranch);
  }
  if (nullableText(draft.specPath) !== before.specPath) patch.specPath = nullableText(draft.specPath);
  return Object.keys(patch).length === 0 ? null : { kind: "update", itemId: before.id, ...patch };
}

/** An item that can be the parent of another item. Every item type can be a parent. */
export interface SlpcParentChoice {
  id: number;
  title: string;
  type: SlpcType;
}

export interface SlpcIntakeDraft {
  summary: string;
  workType: SlpcType;
  lane: SlpcLane;
  parentId: number | null;
}

export function canSubmitIntake(draft: SlpcIntakeDraft): boolean {
  const summary = draft.summary.trim();
  return summary !== "" && summary.length <= SLPC_LIMITS.text;
}

export function buildIntakeChange(draft: SlpcIntakeDraft): SlpcChange {
  return {
    kind: "intake",
    workType: draft.workType,
    summary: draft.summary.trim(),
    lane: draft.lane,
    createItem: true,
    parentId: draft.parentId,
  };
}

export interface SlpcInterventionDraft {
  type: SlpcInterventionType;
  source: SlpcInterventionSource;
  description: string;
  impact: string;
}

export function canSubmitIntervention(draft: SlpcInterventionDraft): boolean {
  const description = draft.description.trim();
  return description !== "" && description.length <= SLPC_LIMITS.text;
}

export function buildInterventionChange(itemId: number, draft: SlpcInterventionDraft): SlpcChange {
  const impact = draft.impact.trim();
  return {
    kind: "intervention",
    itemId,
    type: draft.type,
    source: draft.source,
    description: draft.description.trim(),
    ...(impact === "" ? {} : { impact }),
  };
}

/** Assign change for a picked agent, a typed name, or nobody (null). */
export function buildAssignChange(itemId: number, agentId: string | null, label: string): SlpcChange {
  if (agentId !== null) return { kind: "assign", itemId, assignee: { agentId } };
  const name = label.trim();
  return { kind: "assign", itemId, assignee: name === "" ? null : { label: name } };
}

export interface SlpcPlanDraft {
  title: string;
  acceptanceCriteria: string;
  assigneeAgentId: string | null;
  assigneeLabel: string;
}

export function draftFromPlanItem(item: SlpcWorkItem): SlpcPlanDraft {
  return {
    title: item.title,
    acceptanceCriteria: item.acceptanceCriteria,
    assigneeAgentId: item.assigneeAgentId,
    assigneeLabel: item.assigneeLabel ?? "",
  };
}

export function canSavePlanDraft(draft: SlpcPlanDraft): boolean {
  const title = draft.title.trim();
  return title !== "" && title.length <= SLPC_LIMITS.title;
}

export function buildPlanChanges(
  before: SlpcWorkItem,
  draft: SlpcPlanDraft,
): { update: SlpcChange | null; assign: SlpcChange | null } {
  const patch: SlpcEditFields = {};
  const title = draft.title.trim();
  if (title !== before.title) patch.title = title;
  const criteria = draft.acceptanceCriteria.trim();
  if (criteria !== before.acceptanceCriteria) patch.acceptanceCriteria = criteria;
  const update: SlpcChange | null =
    Object.keys(patch).length === 0 ? null : { kind: "update", itemId: before.id, ...patch };
  const label = draft.assigneeLabel.trim();
  const same =
    draft.assigneeAgentId === before.assigneeAgentId &&
    (draft.assigneeAgentId !== null || label === (before.assigneeLabel ?? ""));
  const assign: SlpcChange | null = same ? null : buildAssignChange(before.id, draft.assigneeAgentId, label);
  return { update, assign };
}

export function approveEntries(items: readonly SlpcWorkItem[]): SlpcApproveEntry[] {
  return items.map((item) => ({ itemId: item.id, updatedAt: item.updatedAt }));
}

export function doneChildren(children: readonly SlpcWorkItem[]): number {
  return children.filter((child) => child.state === "Closed").length;
}

export const PLAN_CHANGED_ERROR = "error.slpc.changed";

export function settleApprove(
  shown: readonly SlpcWorkItem[],
  result: SlpcApproveResult,
): { items: SlpcWorkItem[]; errors: Record<number, string> } {
  const outcomes = new Map(result.items.map((outcome) => [outcome.itemId, outcome]));
  const items: SlpcWorkItem[] = [];
  const errors: Record<number, string> = {};
  for (const item of shown) {
    const outcome = outcomes.get(item.id);
    if (outcome === undefined) {
      items.push(item);
      continue;
    }
    if (outcome.approved) continue;
    items.push(outcome.item ?? item);
    errors[item.id] = outcome.error ?? "error.slpc.approval";
  }
  return { items, errors };
}
