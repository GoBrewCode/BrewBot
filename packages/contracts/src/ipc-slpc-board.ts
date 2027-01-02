import { integerInRange, isBoundedString, isNullableBoundedString } from "./ipc-bounded-values";
import { type DynamicRecord, isBoolean, isDynamicRecord, isOneOf } from "./runtime-values";

// Wire types of the SLPC board. The backend store (src/backend/slpc-board) re-exports these, so keep
// the lists in step with the CHECK constraints of migration 0088.

export const SLPC_TYPES = ["Epic", "Feature", "User Story", "Technical Story", "Task", "Bug", "Testcase"] as const;
export type SlpcType = (typeof SLPC_TYPES)[number];

export const SLPC_STATES = ["New", "Accepted", "Active", "Resolved", "Closed", "Blocked", "Removed"] as const;
export type SlpcState = (typeof SLPC_STATES)[number];

export const SLPC_PRIORITIES = ["P0", "P1", "P2", "P3"] as const;
export type SlpcPriority = (typeof SLPC_PRIORITIES)[number];

export const SLPC_SEVERITIES = ["Low", "Medium", "High", "Critical"] as const;
export type SlpcSeverity = (typeof SLPC_SEVERITIES)[number];

export const SLPC_ROLES = ["supervisor", "chief", "lead", "peer", "qc"] as const;
export type SlpcRole = (typeof SLPC_ROLES)[number];
export const SLPC_REQUIRED_ROLES = ["supervisor", "lead", "peer", "qc"] as const satisfies readonly SlpcRole[];
export type SlpcRequiredRole = (typeof SLPC_REQUIRED_ROLES)[number];
export type SlpcCompanyRole = Extract<SlpcRole, "supervisor" | "chief">;

export const SLPC_TASK_OUTCOMES = ["completed", "failed", "cancelled"] as const;
export type SlpcTaskOutcome = (typeof SLPC_TASK_OUTCOMES)[number];

export const SLPC_ACTIVITY_EVENTS = [
  "assigned",
  "state_changed",
  "updated",
  "reqs_check",
  "review",
  "intervention",
] as const;
export type SlpcActivityEvent = (typeof SLPC_ACTIVITY_EVENTS)[number];

export const SLPC_INTERVENTION_TYPES = ["correction", "override", "escalation", "approval"] as const;
export type SlpcInterventionType = (typeof SLPC_INTERVENTION_TYPES)[number];

export const SLPC_INTERVENTION_SOURCES = ["human", "reviewer", "ci", "agent"] as const;
export type SlpcInterventionSource = (typeof SLPC_INTERVENTION_SOURCES)[number];

export const SLPC_LANES = ["tiny", "normal", "high_risk"] as const;
export type SlpcLane = (typeof SLPC_LANES)[number];

export const SLPC_LIMITS = {
  title: 200,
  text: 4_000,
  path: 1_000,
  branch: 255,
  agentId: 255,
  label: 200,
  channel: 255,
} as const;

export interface SlpcWorkItem {
  id: number;
  type: SlpcType;
  title: string;
  description: string;
  acceptanceCriteria: string;
  state: SlpcState;
  priority: SlpcPriority;
  severity: SlpcSeverity | null;
  parentId: number | null;
  assigneeAgentId: string | null;
  assigneeLabel: string | null;
  worktreePath: string | null;
  worktreeBranch: string | null;
  specPath: string | null;
  channelId: string | null;
  rootTaskId: string | null;
  approvedAt: string | null;
  approvedBy: string | null;
  goal: boolean;
  taskOutcome: SlpcTaskOutcome | null;
  interruptedTaskId?: string;
  qcTaskId: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Rework rounds of one item before a person must decide. */
export const SLPC_MAX_ROUNDS = 3;

export const SLPC_VERDICTS = ["pass", "fail"] as const;
export type SlpcVerdict = (typeof SLPC_VERDICTS)[number];

export const SLPC_STAGES = ["approve", "work", "qc", "lead", "blocked", "done"] as const;
export type SlpcStage = (typeof SLPC_STAGES)[number];

/** One requirement ID of the acceptance criteria. `covered` is true when the latest result names it. */
export interface SlpcRequirement {
  id: string;
  text: string;
  covered: boolean;
}

/** Where an item of a channel is on its way from approval to close. `verdict` is of the current round. */
export interface SlpcReview {
  stage: SlpcStage;
  round: number;
  maxRounds: number;
  /** Times the result came back for form only (missing requirement IDs), which burn no rework round; absent from older hosts. */
  formalReturns?: number;
  verdict: SlpcVerdict | null;
  requirements: readonly SlpcRequirement[];
}

export interface SlpcChannelRole {
  agentId: string;
  role: SlpcRole;
}

export function missingSlpcRoles(roles: readonly SlpcChannelRole[]): SlpcRequiredRole[] {
  return SLPC_REQUIRED_ROLES.filter((role) => !roles.some((entry) => entry.role === role));
}

export interface SlpcChannelInput {
  channelId: string;
}

export interface SlpcSetRoleInput {
  channelId: string;
  agentId: string;
  role: SlpcRole | null;
}

export interface SlpcActivity {
  id: number;
  workItemId: number;
  actor: string;
  event: SlpcActivityEvent;
  oldState: SlpcState | null;
  newState: SlpcState | null;
  detail: string;
  createdAt: string;
}

export interface SlpcIntervention {
  id: number;
  workItemId: number | null;
  type: SlpcInterventionType;
  source: SlpcInterventionSource;
  description: string;
  impact: string;
  createdAt: string;
}

export interface SlpcIntake {
  id: number;
  workType: SlpcType;
  summary: string;
  lane: SlpcLane;
  workItemId: number | null;
  createdAt: string;
}

/** Item counts for the board's top row: one number per state, Removed included. */
export interface SlpcDepartmentCounts {
  channelId: string;
  total: number;
  done: number;
  blocked: number;
  pendingApproval: number;
  /** Active items of the department; absent from older hosts. */
  active?: number;
  /** Items a bot waits on the user for (pending approval, blocked, waiting for an answer); absent from older hosts. */
  needsYou?: number;
  /** Closed since the start of the current day; absent from older hosts. */
  doneToday?: number;
  /** Titles of the items bots work on right now; absent from older hosts. */
  working?: readonly string[];
  /** Bots that own at least one active item; absent from older hosts. */
  busyBots?: number;
}

export interface SlpcLeader {
  agentId: string;
  done: number;
}

export interface SlpcOverview {
  stateCounts: Record<SlpcState, number>;
  pendingApproval: number;
  supervisorAgentId: string | null;
  chiefAgentId: string | null;
  departments: SlpcDepartmentCounts[];
  leaders: SlpcLeader[];
}

export interface SlpcItemFilter {
  channelId?: string;
  parentId?: number;
  state?: SlpcState;
  type?: SlpcType;
  role?: SlpcRole;
  assigneeAgentId?: string;
  assigneeLabel?: string;
  text?: string;
  approval?: "pending";
}

export interface SlpcItemsInput {
  filter?: SlpcItemFilter;
  page?: number;
}

export interface SlpcPage<T> {
  items: readonly T[];
  total: number;
  page: number;
}

export interface SlpcListItem extends SlpcWorkItem {
  childTotal: number;
  childDone: number;
  allowedNextStates: readonly SlpcState[];
}

export type SlpcItemPage = SlpcPage<SlpcListItem>;

export interface SlpcItemInput {
  itemId: number;
}

export interface SlpcItemUsage {
  tokens: number;
  costUsd: number | null;
}

export interface SlpcItemDetail {
  item: SlpcWorkItem;
  activity: readonly SlpcActivity[];
  interventions: readonly SlpcIntervention[];
  children: readonly SlpcWorkItem[];
  /** States the item can move to in one step (R-SB-03). The detail sheet shows only these. */
  allowedNextStates: readonly SlpcState[];
  review?: SlpcReview;
  usage?: SlpcItemUsage;
}

export type SlpcAssignee = { agentId: string } | { label: string } | null;

export interface SlpcNewGoalInput {
  channelId: string;
  title: string;
  description?: string;
}

export interface SlpcApproveEntry {
  itemId: number;
  updatedAt: string;
}

export interface SlpcApproveInput {
  channelId: string;
  items: SlpcApproveEntry[];
}

export interface SlpcApproveOutcome {
  itemId: number;
  approved: boolean;
  error: string | null;
  item: SlpcWorkItem | null;
}

export interface SlpcApproveResult {
  items: SlpcApproveOutcome[];
}

export interface SlpcAskInput {
  channelId: string;
  text: string;
}

/** Fields of a create or an update. Missing keys keep the default (create) or the current value (update). */
export interface SlpcEditFields {
  title?: string;
  description?: string;
  acceptanceCriteria?: string;
  priority?: SlpcPriority;
  severity?: SlpcSeverity | null;
  parentId?: number | null;
  worktreePath?: string | null;
  worktreeBranch?: string | null;
  specPath?: string | null;
}

/** One change to the board. `kind` says which write runs. */
export type SlpcChange =
  | ({ kind: "create"; type: SlpcType } & SlpcEditFields & { title: string })
  | ({ kind: "update"; itemId: number } & SlpcEditFields)
  | { kind: "assign"; itemId: number; assignee: SlpcAssignee }
  | { kind: "transition"; itemId: number; state: SlpcState }
  | { kind: "verdict"; itemId: number; result: SlpcVerdict; evidence: string }
  | {
      kind: "intervention";
      itemId: number | null;
      type: SlpcInterventionType;
      source: SlpcInterventionSource;
      description: string;
      impact?: string;
    }
  | {
      kind: "intake";
      workType: SlpcType;
      summary: string;
      lane: SlpcLane;
      createItem: boolean;
      parentId?: number | null;
      channelId?: string;
    };

/** The result of one change. `itemId` is the item written or created, null when no item is involved. */
export interface SlpcApplyResult {
  itemId: number | null;
  item: SlpcWorkItem | null;
}

/**
 * `autoAcceptChannels`: channels where new work starts without the approval of a person. Left out keeps the list.
 * `runningLimits`: the most work items that run at the same time in a channel. A channel that is not in the
 * record has no limit. Left out keeps the record.
 * `autopilotUntil`: the time (ISO 8601) until which a project channel works without a person. Until then its
 * plans start by themselves and a stopped task is tried again. Left out keeps the record.
 */
export interface SlpcBoardSettings {
  enabled: boolean;
  autoAcceptChannels?: readonly string[];
  runningLimits?: Readonly<Record<string, number>>;
  autopilotUntil?: Readonly<Record<string, string>>;
}

/** The longest time, in hours, that a project can work without a person. */
export const SLPC_AUTOPILOT_MAX_HOURS = 24;

export function slpcAutopilotActive(settings: SlpcBoardSettings, channelId: string, now: number): boolean {
  const left = Date.parse(settings.autopilotUntil?.[channelId] ?? "") - now;
  return left > 0 && left <= SLPC_AUTOPILOT_MAX_HOURS * 3_600_000;
}

/** The highest running limit that a channel can have. */
export const SLPC_RUNNING_LIMIT_MAX = 50;

/** Why a work item waits in the queue of its channel. */
export const SLPC_QUEUE_REASONS = ["runningLimit"] as const;
export type SlpcQueueReason = (typeof SLPC_QUEUE_REASONS)[number];

/** One approved work item that waits for a free place. `position` starts at 1. */
export interface SlpcQueueEntry {
  itemId: number;
  position: number;
  queuedAt: string;
  reason: SlpcQueueReason;
}

/** How many work items of a channel run now, its limit (null: no limit), and the queue in start order. */
export interface SlpcConcurrency {
  running: number;
  limit: number | null;
  queue: SlpcQueueEntry[];
}

export const DEFAULT_SLPC_BOARD_SETTINGS: SlpcBoardSettings = { enabled: true };

// ---- guards ---------------------------------------------------------------------------------

const EDIT_KEYS = [
  "title",
  "description",
  "acceptanceCriteria",
  "priority",
  "severity",
  "parentId",
  "worktreePath",
  "worktreeBranch",
  "specPath",
] as const;

function hasOnly(value: DynamicRecord, keys: readonly string[]): boolean {
  return Object.keys(value).every((key) => keys.includes(key));
}

function isOptional<T>(value: unknown, guard: (candidate: unknown) => candidate is T): boolean {
  return value === undefined || guard(value);
}

function isItemId(value: unknown): value is number {
  return integerInRange(value, 1, Number.MAX_SAFE_INTEGER);
}

function isNullableItemId(value: unknown): value is number | null {
  return value === null || isItemId(value);
}

function isEditFields(value: DynamicRecord, keys: readonly string[]): boolean {
  if (!hasOnly(value, keys)) return false;
  return (
    isOptional(value.title, (candidate): candidate is string => isBoundedString(candidate, SLPC_LIMITS.title)) &&
    isOptional(value.description, (candidate): candidate is string => isBoundedString(candidate, SLPC_LIMITS.text)) &&
    isOptional(value.acceptanceCriteria, (candidate): candidate is string =>
      isBoundedString(candidate, SLPC_LIMITS.text),
    ) &&
    isOptional(value.priority, (candidate): candidate is SlpcPriority => isOneOf(SLPC_PRIORITIES, candidate)) &&
    isOptional(
      value.severity,
      (candidate): candidate is SlpcSeverity | null => candidate === null || isOneOf(SLPC_SEVERITIES, candidate),
    ) &&
    isOptional(value.parentId, isNullableItemId) &&
    isOptional(value.worktreePath, (candidate): candidate is string | null =>
      isNullableBoundedString(candidate, SLPC_LIMITS.path),
    ) &&
    isOptional(value.worktreeBranch, (candidate): candidate is string | null =>
      isNullableBoundedString(candidate, SLPC_LIMITS.branch),
    ) &&
    isOptional(value.specPath, (candidate): candidate is string | null =>
      isNullableBoundedString(candidate, SLPC_LIMITS.path),
    )
  );
}

const ITEMS_FILTER_KEYS = [
  "channelId",
  "parentId",
  "state",
  "type",
  "role",
  "assigneeAgentId",
  "assigneeLabel",
  "text",
  "approval",
] as const;

export function isSlpcItemsInput(value: unknown): value is SlpcItemsInput {
  if (!isDynamicRecord(value) || !hasOnly(value, ["filter", "page"])) return false;
  if (value.page !== undefined && !integerInRange(value.page, 1, Number.MAX_SAFE_INTEGER)) return false;
  if (value.filter === undefined) return true;
  const filter = value.filter;
  if (!isDynamicRecord(filter) || !hasOnly(filter, ITEMS_FILTER_KEYS)) return false;
  return (
    isOptional(filter.channelId, (candidate): candidate is string => isBoundedString(candidate, SLPC_LIMITS.channel)) &&
    isOptional(filter.parentId, isItemId) &&
    isOptional(filter.state, (candidate): candidate is SlpcState => isOneOf(SLPC_STATES, candidate)) &&
    isOptional(filter.type, (candidate): candidate is SlpcType => isOneOf(SLPC_TYPES, candidate)) &&
    isOptional(filter.role, (candidate): candidate is SlpcRole => isOneOf(SLPC_ROLES, candidate)) &&
    isOptional(filter.assigneeAgentId, (candidate): candidate is string =>
      isBoundedString(candidate, SLPC_LIMITS.agentId),
    ) &&
    isOptional(filter.assigneeLabel, (candidate): candidate is string =>
      isBoundedString(candidate, SLPC_LIMITS.label),
    ) &&
    isOptional(filter.text, (candidate): candidate is string => isBoundedString(candidate, SLPC_LIMITS.title)) &&
    isOptional(filter.approval, (candidate): candidate is "pending" => candidate === "pending")
  );
}

export function isSlpcItemInput(value: unknown): value is SlpcItemInput {
  return isDynamicRecord(value) && hasOnly(value, ["itemId"]) && isItemId(value.itemId);
}

export function isSlpcNewGoalInput(value: unknown): value is SlpcNewGoalInput {
  return (
    isDynamicRecord(value) &&
    hasOnly(value, ["channelId", "title", "description"]) &&
    isChannelId(value.channelId) &&
    isBoundedString(value.title, SLPC_LIMITS.title) &&
    value.title.trim().length > 0 &&
    isOptional(value.description, (candidate): candidate is string => isBoundedString(candidate, SLPC_LIMITS.text))
  );
}

export function isSlpcApproveInput(value: unknown): value is SlpcApproveInput {
  return (
    isDynamicRecord(value) &&
    hasOnly(value, ["channelId", "items"]) &&
    isChannelId(value.channelId) &&
    Array.isArray(value.items) &&
    value.items.length >= 1 &&
    value.items.length <= 200 &&
    value.items.every(
      (entry: unknown) =>
        isDynamicRecord(entry) &&
        hasOnly(entry, ["itemId", "updatedAt"]) &&
        isItemId(entry.itemId) &&
        isBoundedString(entry.updatedAt, 64),
    )
  );
}

export function isSlpcAskInput(value: unknown): value is SlpcAskInput {
  return (
    isDynamicRecord(value) &&
    hasOnly(value, ["channelId", "text"]) &&
    isChannelId(value.channelId) &&
    isBoundedString(value.text, SLPC_LIMITS.text) &&
    value.text.trim().length > 0
  );
}

function isChannelId(value: unknown): value is string {
  return isBoundedString(value, SLPC_LIMITS.channel) && value.length > 0;
}

export function isSlpcChannelInput(value: unknown): value is SlpcChannelInput {
  return isDynamicRecord(value) && hasOnly(value, ["channelId"]) && isChannelId(value.channelId);
}

export function isSlpcSetRoleInput(value: unknown): value is SlpcSetRoleInput {
  return (
    isDynamicRecord(value) &&
    hasOnly(value, ["channelId", "agentId", "role"]) &&
    isChannelId(value.channelId) &&
    isBoundedString(value.agentId, SLPC_LIMITS.agentId) &&
    value.agentId.length > 0 &&
    (value.role === null || isOneOf(SLPC_ROLES, value.role))
  );
}

function isAssignee(value: unknown): value is SlpcAssignee {
  if (value === null) return true;
  if (!isDynamicRecord(value)) return false;
  if (hasOnly(value, ["agentId"]))
    return isBoundedString(value.agentId, SLPC_LIMITS.agentId) && value.agentId.length > 0;
  if (hasOnly(value, ["label"])) return isBoundedString(value.label, SLPC_LIMITS.label);
  return false;
}

export function isSlpcChange(value: unknown): value is SlpcChange {
  if (!isDynamicRecord(value) || typeof value.kind !== "string") return false;
  switch (value.kind) {
    case "create":
      return (
        isOneOf(SLPC_TYPES, value.type) &&
        isBoundedString(value.title, SLPC_LIMITS.title) &&
        isEditFields(value, ["kind", "type", ...EDIT_KEYS])
      );
    case "update":
      return isItemId(value.itemId) && isEditFields(value, ["kind", "itemId", ...EDIT_KEYS]);
    case "assign":
      return hasOnly(value, ["kind", "itemId", "assignee"]) && isItemId(value.itemId) && isAssignee(value.assignee);
    case "transition":
      return hasOnly(value, ["kind", "itemId", "state"]) && isItemId(value.itemId) && isOneOf(SLPC_STATES, value.state);
    case "verdict":
      return (
        hasOnly(value, ["kind", "itemId", "result", "evidence"]) &&
        isItemId(value.itemId) &&
        isOneOf(SLPC_VERDICTS, value.result) &&
        isBoundedString(value.evidence, SLPC_LIMITS.text) &&
        value.evidence.trim().length > 0
      );
    case "intervention":
      return (
        hasOnly(value, ["kind", "itemId", "type", "source", "description", "impact"]) &&
        isNullableItemId(value.itemId) &&
        isOneOf(SLPC_INTERVENTION_TYPES, value.type) &&
        isOneOf(SLPC_INTERVENTION_SOURCES, value.source) &&
        isBoundedString(value.description, SLPC_LIMITS.text) &&
        value.description.trim().length > 0 &&
        isOptional(value.impact, (candidate): candidate is string => isBoundedString(candidate, SLPC_LIMITS.text))
      );
    case "intake":
      return (
        hasOnly(value, ["kind", "workType", "summary", "lane", "createItem", "parentId", "channelId"]) &&
        isOneOf(SLPC_TYPES, value.workType) &&
        isBoundedString(value.summary, SLPC_LIMITS.text) &&
        value.summary.trim().length > 0 &&
        isOneOf(SLPC_LANES, value.lane) &&
        isBoolean(value.createItem) &&
        isOptional(value.parentId, isNullableItemId) &&
        isOptional(value.channelId, isChannelId)
      );
    default:
      return false;
  }
}

export function isSlpcBoardSettings(value: unknown): value is SlpcBoardSettings {
  return (
    isDynamicRecord(value) &&
    hasOnly(value, ["enabled", "autoAcceptChannels", "runningLimits", "autopilotUntil"]) &&
    isBoolean(value.enabled) &&
    isOptional(
      value.autoAcceptChannels,
      (list): list is string[] => Array.isArray(list) && list.length <= 1_000 && list.every(isChannelId),
    ) &&
    isOptional(value.runningLimits, isRunningLimits) &&
    isOptional(value.autopilotUntil, isAutopilotUntil)
  );
}

function isAutopilotUntil(value: unknown): value is Record<string, string> {
  if (!isDynamicRecord(value)) return false;
  const entries = Object.entries(value);
  return (
    entries.length <= 1_000 &&
    entries.every(
      ([channelId, until]) => isChannelId(channelId) && isBoundedString(until, 40) && !Number.isNaN(Date.parse(until)),
    )
  );
}

function isRunningLimits(value: unknown): value is Record<string, number> {
  if (!isDynamicRecord(value)) return false;
  const entries = Object.entries(value);
  return (
    entries.length <= 1_000 &&
    entries.every(([channelId, limit]) => isChannelId(channelId) && integerInRange(limit, 1, SLPC_RUNNING_LIMIT_MAX))
  );
}

// ---- response guards (the preload checks what main sends back) -------------------------------

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === "string";
}

function isNullableNumber(value: unknown): value is number | null {
  return value === null || typeof value === "number";
}

export function isSlpcWorkItem(value: unknown): value is SlpcWorkItem {
  return (
    isDynamicRecord(value) &&
    typeof value.id === "number" &&
    isOneOf(SLPC_TYPES, value.type) &&
    typeof value.title === "string" &&
    typeof value.description === "string" &&
    typeof value.acceptanceCriteria === "string" &&
    isOneOf(SLPC_STATES, value.state) &&
    isOneOf(SLPC_PRIORITIES, value.priority) &&
    (value.severity === null || isOneOf(SLPC_SEVERITIES, value.severity)) &&
    isNullableNumber(value.parentId) &&
    isNullableString(value.assigneeAgentId) &&
    isNullableString(value.assigneeLabel) &&
    isNullableString(value.worktreePath) &&
    isNullableString(value.worktreeBranch) &&
    isNullableString(value.specPath) &&
    isNullableString(value.channelId) &&
    isNullableString(value.rootTaskId) &&
    isNullableString(value.approvedAt) &&
    isNullableString(value.approvedBy) &&
    typeof value.goal === "boolean" &&
    (value.taskOutcome === null || isOneOf(SLPC_TASK_OUTCOMES, value.taskOutcome)) &&
    (value.interruptedTaskId === undefined || typeof value.interruptedTaskId === "string") &&
    isNullableString(value.qcTaskId) &&
    typeof value.createdAt === "string" &&
    typeof value.updatedAt === "string"
  );
}

function isStateCounts(value: unknown): value is Record<SlpcState, number> {
  return isDynamicRecord(value) && SLPC_STATES.every((state) => typeof value[state] === "number");
}

function isLeader(value: unknown): value is SlpcLeader {
  return isDynamicRecord(value) && typeof value.agentId === "string" && typeof value.done === "number";
}

function isDepartmentCounts(value: unknown): value is SlpcDepartmentCounts {
  return (
    isDynamicRecord(value) &&
    typeof value.channelId === "string" &&
    typeof value.total === "number" &&
    typeof value.done === "number" &&
    typeof value.blocked === "number" &&
    typeof value.pendingApproval === "number"
  );
}

export function isSlpcOverview(value: unknown): value is SlpcOverview {
  return (
    isDynamicRecord(value) &&
    isStateCounts(value.stateCounts) &&
    typeof value.pendingApproval === "number" &&
    (value.supervisorAgentId === null || typeof value.supervisorAgentId === "string") &&
    (value.chiefAgentId === null || typeof value.chiefAgentId === "string") &&
    Array.isArray(value.departments) &&
    value.departments.every(isDepartmentCounts) &&
    Array.isArray(value.leaders) &&
    value.leaders.every(isLeader)
  );
}

export function isSlpcItemPage(value: unknown): value is SlpcItemPage {
  return (
    isDynamicRecord(value) &&
    Array.isArray(value.items) &&
    value.items.every(
      (item: unknown) =>
        isSlpcWorkItem(item) &&
        isDynamicRecord(item) &&
        Array.isArray(item.allowedNextStates) &&
        item.allowedNextStates.every((state: unknown) => isOneOf(SLPC_STATES, state)) &&
        typeof item.childTotal === "number" &&
        typeof item.childDone === "number",
    ) &&
    typeof value.total === "number" &&
    typeof value.page === "number"
  );
}

function isSlpcReview(value: unknown): value is SlpcReview {
  return (
    isDynamicRecord(value) &&
    isOneOf(SLPC_STAGES, value.stage) &&
    typeof value.round === "number" &&
    typeof value.maxRounds === "number" &&
    (value.formalReturns === undefined || typeof value.formalReturns === "number") &&
    (value.verdict === null || isOneOf(SLPC_VERDICTS, value.verdict)) &&
    Array.isArray(value.requirements) &&
    value.requirements.every(
      (entry: unknown) =>
        isDynamicRecord(entry) &&
        typeof entry.id === "string" &&
        typeof entry.text === "string" &&
        isBoolean(entry.covered),
    )
  );
}

export function isSlpcItemDetail(value: unknown): value is SlpcItemDetail {
  return (
    isDynamicRecord(value) &&
    isSlpcWorkItem(value.item) &&
    Array.isArray(value.activity) &&
    value.activity.every(isDynamicRecord) &&
    Array.isArray(value.interventions) &&
    value.interventions.every(isDynamicRecord) &&
    Array.isArray(value.children) &&
    value.children.every(isSlpcWorkItem) &&
    isOptional(value.review, isSlpcReview) &&
    Array.isArray(value.allowedNextStates) &&
    value.allowedNextStates.every((state: unknown) => isOneOf(SLPC_STATES, state))
  );
}

export function isSlpcChannelRoles(value: unknown): value is SlpcChannelRole[] {
  return (
    Array.isArray(value) &&
    value.every(
      (entry: unknown) =>
        isDynamicRecord(entry) && typeof entry.agentId === "string" && isOneOf(SLPC_ROLES, entry.role),
    )
  );
}

export function isSlpcConcurrency(value: unknown): value is SlpcConcurrency {
  return (
    isDynamicRecord(value) &&
    typeof value.running === "number" &&
    (value.limit === null || typeof value.limit === "number") &&
    Array.isArray(value.queue) &&
    value.queue.every(
      (entry: unknown) =>
        isDynamicRecord(entry) &&
        typeof entry.itemId === "number" &&
        typeof entry.position === "number" &&
        typeof entry.queuedAt === "string" &&
        isOneOf(SLPC_QUEUE_REASONS, entry.reason),
    )
  );
}

export function isSlpcItemDetailOrNull(value: unknown): value is SlpcItemDetail | null {
  return value === null || isSlpcItemDetail(value);
}

export function isSlpcApplyResult(value: unknown): value is SlpcApplyResult {
  return (
    isDynamicRecord(value) && isNullableNumber(value.itemId) && (value.item === null || isSlpcWorkItem(value.item))
  );
}

export function isSlpcApproveResult(value: unknown): value is SlpcApproveResult {
  return (
    isDynamicRecord(value) &&
    Array.isArray(value.items) &&
    value.items.every(
      (entry: unknown) =>
        isDynamicRecord(entry) &&
        typeof entry.itemId === "number" &&
        typeof entry.approved === "boolean" &&
        isNullableString(entry.error) &&
        (entry.item === null || isSlpcWorkItem(entry.item)),
    )
  );
}

/**
 * Project events written into the activity log as `updated` rows by BrewBot itself. The detail starts with
 * the tag, so only these rows match: flow notes start with fixed text, and agent text is never their first word.
 */
export const SLPC_PROJECT_EVENT_TAGS = [
  "approved",
  "sent back",
  "stopped",
  "resumed",
  "pushed",
  "conflict",
  "edited",
] as const;
export type SlpcProjectEventTag = (typeof SLPC_PROJECT_EVENT_TAGS)[number];

export function slpcProjectEventDetail(tag: SlpcProjectEventTag, text: string): string {
  return text.trim() === "" ? `project:${tag}` : `project:${tag}\n${text.trim()}`;
}

export function parseSlpcProjectEventDetail(detail: string): { tag: SlpcProjectEventTag; text: string } | null {
  const match = /^project:(approved|sent back|stopped|resumed|pushed|conflict|edited)(?:\n([\s\S]*))?$/.exec(detail);
  const tag = SLPC_PROJECT_EVENT_TAGS.find((entry) => entry === match?.[1]);
  return tag === undefined ? null : { tag, text: match?.[2] ?? "" };
}
