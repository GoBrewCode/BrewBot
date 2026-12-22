import type { SlpcPriority, SlpcRole, SlpcRoom, SlpcState, SlpcType } from "@brewbot/contracts/ipc";
import type { AppTextKey } from "@brewbot/i18n";
import type { AgentProfile } from "../../data";

export type SlpcBoardAgent = Pick<
  AgentProfile,
  "id" | "name" | "avatarSeed" | "avatarHue" | "avatarColor" | "avatarUrl"
>;

export type SlpcBoardStatus = "loading" | "ready" | "error";

/** Tone of a state badge. The view maps each tone to a badge variant. */
export type SlpcTone = "neutral" | "info" | "success" | "warning" | "danger" | "primary";

export const SLPC_PAGE_SIZE = 50;

/** What the list shows. `null` means the value is not filtered. */
export interface SlpcBoardFilter {
  state: SlpcState | null;
  type: SlpcType | null;
  role: SlpcRole | null;
  assigneeAgentId: string | null;
  text: string;
}

export const EMPTY_SLPC_FILTER: SlpcBoardFilter = {
  state: null,
  type: null,
  role: null,
  assigneeAgentId: null,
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

export interface RoomProgress {
  closed: number;
  total: number;
  percent: number;
}

export function roomProgress(room: SlpcRoom): RoomProgress {
  const percent = room.total === 0 ? 0 : Math.round((room.closed / room.total) * 100);
  return { closed: room.closed, total: room.total, percent };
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
    filter.text.trim() === ""
  );
}

/** Maps a select value back to its option, or null for the "All" option (empty value). */
export function pickOption<T extends string>(options: readonly T[], value: string): T | null {
  return options.find((option) => option === value) ?? null;
}
