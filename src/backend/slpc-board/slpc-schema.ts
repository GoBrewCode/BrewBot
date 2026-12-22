// Lists and row types of the SLPC board. Keep the values in step with migration 0088 (CHECK lists).
// No imports from other backend modules: a later step may move these to contracts.

export const SLPC_TYPES = ["Epic", "Feature", "User Story", "Technical Story", "Task", "Bug", "Testcase"] as const;
export type SlpcType = (typeof SLPC_TYPES)[number];

export const SLPC_STATES = ["New", "Accepted", "Active", "Resolved", "Closed", "Blocked", "Removed"] as const;
export type SlpcState = (typeof SLPC_STATES)[number];

export const SLPC_PRIORITIES = ["P0", "P1", "P2", "P3"] as const;
export type SlpcPriority = (typeof SLPC_PRIORITIES)[number];

export const SLPC_SEVERITIES = ["Low", "Medium", "High", "Critical"] as const;
export type SlpcSeverity = (typeof SLPC_SEVERITIES)[number];

export const SLPC_ROLES = ["supervisor", "lead", "peer", "qc"] as const;
export type SlpcRole = (typeof SLPC_ROLES)[number];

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

export const SLPC_PAGE_SIZE = 50;

/** Error key returned by the service and the agent tool while the switch is off (R-SB-07). */
export const SLPC_OFF_ERROR = "error.slpc.off" as const;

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
  createdAt: string;
  updatedAt: string;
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

/** An Epic shown as a room, with its children counted. */
export interface SlpcRoom {
  item: SlpcWorkItem;
  total: number;
  closed: number;
}

export interface SlpcItemFilter {
  parentId?: number;
  state?: SlpcState;
  type?: SlpcType;
  role?: SlpcRole;
  assigneeAgentId?: string;
  assigneeLabel?: string;
  text?: string;
}

export interface SlpcPage<T> {
  items: readonly T[];
  total: number;
  page: number;
}

export interface SlpcItemDetail {
  item: SlpcWorkItem;
  activity: readonly SlpcActivity[];
  interventions: readonly SlpcIntervention[];
  children: readonly SlpcWorkItem[];
}
