import {
  PROJECT_CELL_LIMIT,
  PROJECT_TASK_COLUMNS,
  type ProjectCell,
  type ProjectCellKind,
  type ProjectTaskColumn,
  type ProjectTaskProgress,
  type SlpcListItem,
} from "@brewbot/contracts/ipc";
import type { AppTextKey } from "@brewbot/i18n";

export const FACTORY_COLUMNS = PROJECT_TASK_COLUMNS;
export type FactoryColumn = ProjectTaskColumn;
export type TaskStep = ProjectTaskProgress["step"];

export const COLUMN_STATE = {
  todo: "New",
  doing: "Active",
  needsYou: "Blocked",
  done: "Closed",
} as const;

export const COLUMN_KEY = {
  todo: "factoryProject.column.todo",
  doing: "factoryProject.column.doing",
  needsYou: "factoryProject.column.needsYou",
  done: "factoryProject.done",
} as const satisfies Record<FactoryColumn, AppTextKey>;

export const CELL_KEY = {
  commit: "factoryProject.legend.commit",
  running: "factoryProject.legend.running",
  open: "factoryProject.open",
  error: "factoryProject.legend.error",
} as const satisfies Record<ProjectCellKind, AppTextKey>;

export const STEP_KEY = {
  notApproved: "factoryProject.step.notApproved",
  queued: "factoryProject.step.queued",
  starting: "factoryProject.step.starting",
  working: "factoryProject.working",
  inReview: "factoryProject.step.inReview",
  ready: "factoryProject.step.ready",
  stopped: "factoryProject.stopped",
  blocked: "factoryProject.step.blocked",
  done: "factoryProject.done",
} as const satisfies Record<TaskStep, AppTextKey>;

export const GRID_COLUMNS = 30;
export const GRID_SLOTS = PROJECT_CELL_LIMIT;
export const GRID_MIN_ROWS = 6;
export const GRID_MAX_ROWS = GRID_SLOTS / GRID_COLUMNS;

export type CellFilter = "all" | "running" | "commit" | "error";
export type TaskProgressMap = ReadonlyMap<number, ProjectTaskProgress>;

export function gridRows(used: number): number {
  return Math.min(GRID_MAX_ROWS, Math.max(GRID_MIN_ROWS, Math.ceil((used + 1) / GRID_COLUMNS)));
}

export function gridSlots(cells: readonly ProjectCell[]): readonly (ProjectCell | null)[] {
  return Array.from({ length: gridRows(cells.length) * GRID_COLUMNS }, (_, index) => cells[index] ?? null);
}

export function kindCounts(cells: readonly ProjectCell[]): Record<ProjectCellKind | "unused", number> {
  const shown = cells.slice(0, GRID_SLOTS);
  const counts = { commit: 0, running: 0, open: 0, error: 0, unused: GRID_SLOTS - shown.length };
  for (const cell of shown) counts[cell.kind] += 1;
  return counts;
}

export function matchesCell(cell: ProjectCell, filter: CellFilter, query: string, bot: string): boolean {
  if (filter === "running" ? cell.kind !== "running" && cell.kind !== "open" : filter !== "all" && cell.kind !== filter)
    return false;
  const needle = query.trim().toLowerCase();
  if (needle === "") return true;
  return [bot, String(cell.itemId), cell.itemTitle, cell.sha ?? "", cell.subject ?? ""]
    .join(" ")
    .toLowerCase()
    .includes(needle);
}

export function columnOf(item: SlpcListItem, progress: ProjectTaskProgress | undefined): FactoryColumn {
  if (progress !== undefined) return progress.column;
  return item.state === "Closed" ? "done" : "todo";
}

export function statusOfCell(
  cell: ProjectCell,
  progress: TaskProgressMap,
  tasks: ReadonlyMap<number, SlpcListItem>,
): FactoryColumn | "error" | null {
  if (cell.kind === "error") return "error";
  const item = tasks.get(cell.itemId);
  if (item === undefined) return null;
  return columnOf(item, progress.get(cell.itemId));
}

export type DropCheck = { ok: true; action: "review" | "open" | "resume" } | { ok: false; reason: AppTextKey | null };

export const REFUSAL_KEY = {
  running: "factoryProject.drop.running",
  noReview: "factoryProject.drop.noReview",
  unchanged: "factoryProject.drop.unchanged",
} as const;

// Only moves that do something are allowed; BrewBot sets every other column.
export function checkDrop(
  item: SlpcListItem,
  column: FactoryColumn,
  progress: ProjectTaskProgress | undefined,
): DropCheck {
  const from = columnOf(item, progress);
  const step = progress?.step;
  if (from === column) return { ok: false, reason: null };
  if (from === "needsYou" && column === "done") {
    return progress?.reviewable ? { ok: true, action: "review" } : { ok: false, reason: REFUSAL_KEY.noReview };
  }
  if (from === "todo" && column === "doing" && step === "notApproved") return { ok: true, action: "open" };
  if (from === "needsYou" && column === "doing" && (step === "stopped" || step === "blocked")) {
    return { ok: true, action: "resume" };
  }
  if (from === "doing") return { ok: false, reason: REFUSAL_KEY.running };
  return { ok: false, reason: REFUSAL_KEY.unchanged };
}

export function barPercents(values: readonly number[]): number[] {
  const max = Math.max(1, ...values);
  return values.map((value) => Math.round((value / max) * 100));
}

const STEPS_BY_COLUMN: Record<FactoryColumn, readonly TaskStep[]> = {
  todo: ["notApproved", "queued"],
  doing: ["starting", "working"],
  needsYou: ["ready", "inReview", "stopped", "blocked"],
  done: ["done"],
};

// A step is shown only when it fits the column; otherwise the card shows no step text.
export function stepAgrees(column: FactoryColumn, step: TaskStep | undefined): boolean {
  return step !== undefined && STEPS_BY_COLUMN[column].includes(step);
}
