import type { SlpcChannelRole, SlpcListItem } from "@brewbot/contracts/ipc";
import type { AppTextKey } from "@brewbot/i18n";
import { awaitsApproval } from "./slpc-board-model";

/** The five factory columns and the SLPC states each one shows (R-FAC-01). */
export const FACTORY_COLUMNS = [
  "todo",
  "doing",
  "checking",
  "needsYou",
  "done",
] as const satisfies readonly FactoryColumn[];

export type FactoryColumn = "todo" | "doing" | "checking" | "needsYou" | "done";

export const FACTORY_COLUMN_KEY: Record<FactoryColumn, AppTextKey> = {
  todo: "slpcBoard.factory.column.todo",
  doing: "slpcBoard.factory.column.doing",
  checking: "slpcBoard.factory.column.checking",
  needsYou: "slpcBoard.factory.column.needsYou",
  done: "slpcBoard.factory.column.done",
};

/** A bot waits on the person when it is paused, blocked, or awaiting an approval. */
export function needsThePerson(item: SlpcListItem): boolean {
  return (
    item.state === "Blocked" || item.interruptedTaskId != null || awaitsApproval(item) || item.taskOutcome !== null
  );
}

export function factoryColumnOf(item: SlpcListItem): FactoryColumn | null {
  if (item.state === "Removed") return null;
  if (item.state === "Closed") return "done";
  if (needsThePerson(item)) return "needsYou";
  if (item.state === "Resolved") return "checking";
  if (item.state === "Active") return "doing";
  return "todo";
}

export interface FactoryColumnView {
  column: FactoryColumn;
  items: readonly SlpcListItem[];
}

/** Split one factory's items into the five columns, in the fixed column order (R-FAC-01). */
export function factoryColumns(items: readonly SlpcListItem[]): readonly FactoryColumnView[] {
  const buckets = new Map<FactoryColumn, SlpcListItem[]>(FACTORY_COLUMNS.map((column) => [column, []]));
  for (const item of items) {
    const column = factoryColumnOf(item);
    if (column !== null) buckets.get(column)?.push(item);
  }
  return FACTORY_COLUMNS.map((column) => ({ column, items: buckets.get(column) ?? [] }));
}

/** Share of child items done, as 0..100, or null when the item has no children to count. */
export function itemPercent(item: SlpcListItem): number | null {
  if (item.childTotal <= 0) return null;
  return Math.round((item.childDone / item.childTotal) * 100);
}

/** Count of the factory's items that wait on the person right now. */
export function pendingCount(items: readonly SlpcListItem[]): number {
  return items.filter((item) => awaitsApproval(item)).length;
}

/** Items in a factory that are not closed, removed or done: the work on the board. */
export function openItems(items: readonly SlpcListItem[]): readonly SlpcListItem[] {
  return items.filter((item) => item.state !== "Closed" && item.state !== "Removed");
}

export interface FactoryBot {
  agentId: string;
  role: SlpcChannelRole["role"] | null;
  workingOn: readonly SlpcListItem[];
  waitingForPerson: boolean;
}

/** Role label key for a bot row; a member with no SLPC role shows no badge. */
export function botRoleKey(role: SlpcChannelRole["role"] | null): AppTextKey | null {
  switch (role) {
    case "supervisor":
      return "slpcBoard.role.supervisor";
    case "chief":
      return "slpcBoard.role.chief";
    case "lead":
      return "slpcBoard.role.lead";
    case "peer":
      return "slpcBoard.role.peer";
    case "qc":
      return "slpcBoard.role.qc";
    default:
      return null;
  }
}

/** One row in the left rail: the bot, its SLPC role, and the items it works on (R-FAC-04). */
export function factoryBots(roles: readonly SlpcChannelRole[], items: readonly SlpcListItem[]): readonly FactoryBot[] {
  return roles.map((entry) => {
    const mine = items.filter((item) => item.assigneeAgentId === entry.agentId);
    return {
      agentId: entry.agentId,
      role: entry.role,
      workingOn: mine.filter((item) => item.state === "Active"),
      waitingForPerson: mine.some((item) => needsThePerson(item)),
    };
  });
}

/** True when the person can approve at least one item through the app's own flow (R-FAC-03). */
export function canApproveAny(items: readonly SlpcListItem[]): boolean {
  return items.some((item) => awaitsApproval(item));
}

export type FactoryPreviewState = "running" | "stopped";

/** Brief line under each bot in the bottom strip: what it does and where it stands (R-FAC-05). */
export function botPreview(item: SlpcListItem): { title: string; state: FactoryPreviewState } {
  return { title: item.title, state: item.state === "Active" ? "running" : "stopped" };
}
