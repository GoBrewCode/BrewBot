import {
  SLPC_MAX_ROUNDS,
  type SlpcActivity,
  type SlpcActivityEvent,
  type SlpcChannelRole,
  type SlpcItemDetail,
  type SlpcListItem,
  type SlpcStage,
} from "@brewbot/contracts/ipc";
import { markdownPlainText } from "@brewbot/contracts/markdown-preview-text";
import type { AppTextKey } from "@brewbot/i18n";
import { awaitsApproval, needsAttention } from "./slpc-board-model";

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

export type FactoryBotStatus = "working" | "idle" | "waiting" | "limited";

export type FactoryBotStatuses = Readonly<Record<string, FactoryBotStatus>>;

const NO_STATUSES: FactoryBotStatuses = {};

export function botWaitsForAnswer(item: SlpcListItem, statuses: FactoryBotStatuses): boolean {
  return item.state === "Active" && item.assigneeAgentId !== null && statuses[item.assigneeAgentId] === "waiting";
}

export function needsThePerson(item: SlpcListItem, statuses: FactoryBotStatuses = NO_STATUSES): boolean {
  return (
    item.state === "Blocked" ||
    item.interruptedTaskId != null ||
    awaitsApproval(item) ||
    needsAttention(item) ||
    botWaitsForAnswer(item, statuses)
  );
}

export function factoryColumnOf(item: SlpcListItem, statuses: FactoryBotStatuses = NO_STATUSES): FactoryColumn | null {
  if (item.state === "Removed") return null;
  if (item.state === "Closed") return "done";
  if (needsThePerson(item, statuses)) return "needsYou";
  if (item.state === "Resolved") return "checking";
  if (item.state === "Active") return "doing";
  return "todo";
}

export interface FactoryColumnView {
  column: FactoryColumn;
  items: readonly SlpcListItem[];
}

export function factoryColumns(
  items: readonly SlpcListItem[],
  statuses: FactoryBotStatuses = NO_STATUSES,
): readonly FactoryColumnView[] {
  const buckets = new Map<FactoryColumn, SlpcListItem[]>(FACTORY_COLUMNS.map((column) => [column, []]));
  for (const item of items) {
    const column = factoryColumnOf(item, statuses);
    if (column !== null) buckets.get(column)?.push(item);
  }
  return FACTORY_COLUMNS.map((column) => ({ column, items: buckets.get(column) ?? [] }));
}

export interface FactoryCardFacts {
  stage: SlpcStage | null;
  round: number;
  maxRounds: number;
  startedAt: string | null;
  tokens: number | null;
  requirementsDone: number;
  requirementsTotal: number;
}

const STAGE_PERCENT: Record<SlpcStage, number> = {
  approve: 0,
  work: 25,
  blocked: 25,
  qc: 50,
  lead: 75,
  done: 100,
};

export function fallbackStage(item: SlpcListItem): SlpcStage | null {
  if (item.state === "Closed") return "done";
  if (item.state === "Blocked") return "blocked";
  if (awaitsApproval(item)) return "approve";
  if (item.state === "Active") return "work";
  if (item.state === "Resolved") return item.qcTaskId === null ? "lead" : "qc";
  return null;
}

function lastStartOf(activity: readonly SlpcActivity[]): string | null {
  let latest: string | null = null;
  for (const entry of activity) {
    if (entry.event !== "state_changed" || entry.newState !== "Active") continue;
    if (latest === null || Date.parse(entry.createdAt) > Date.parse(latest)) latest = entry.createdAt;
  }
  return latest;
}

export function factoryCardFacts(item: SlpcListItem, detail: SlpcItemDetail | undefined): FactoryCardFacts {
  const requirements = detail?.review?.requirements ?? [];
  const tokens = detail?.usage?.tokens ?? 0;
  return {
    stage: detail?.review?.stage ?? fallbackStage(item),
    round: detail?.review?.round ?? 1,
    maxRounds: detail?.review?.maxRounds ?? SLPC_MAX_ROUNDS,
    startedAt: lastStartOf(detail?.activity ?? []) ?? item.approvedAt,
    tokens: tokens > 0 ? tokens : null,
    requirementsDone: requirements.filter((requirement) => requirement.covered).length,
    requirementsTotal: requirements.length,
  };
}

export function itemPercent(item: SlpcListItem, facts: FactoryCardFacts): number {
  if (item.childTotal > 0) return Math.round((item.childDone / item.childTotal) * 100);
  if (facts.stage === "done") return 100;
  if (facts.requirementsTotal > 0 && (facts.stage === "work" || facts.stage === "blocked")) {
    const share = facts.requirementsDone / facts.requirementsTotal;
    return Math.round(STAGE_PERCENT.work + share * (STAGE_PERCENT.qc - STAGE_PERCENT.work));
  }
  return facts.stage === null ? 0 : STAGE_PERCENT[facts.stage];
}

export function runningMs(item: SlpcListItem, facts: FactoryCardFacts, now: number): number | null {
  if (item.state !== "Active" || facts.startedAt === null) return null;
  const started = Date.parse(facts.startedAt);
  return Number.isFinite(started) ? Math.max(0, now - started) : null;
}

export const STAGE_KEY: Record<SlpcStage, AppTextKey> = {
  approve: "slpcBoard.review.stage.approve",
  work: "slpcBoard.review.stage.work",
  qc: "slpcBoard.review.stage.qc",
  lead: "slpcBoard.review.stage.lead",
  blocked: "slpcBoard.review.blocked",
  done: "slpcBoard.review.stage.closed",
};

export function pendingCount(items: readonly SlpcListItem[]): number {
  return items.filter((item) => awaitsApproval(item)).length;
}

export interface FactoryBot {
  agentId: string;
  role: SlpcChannelRole["role"] | null;
  status: FactoryBotStatus;
  workingOn: readonly SlpcListItem[];
  waitingForPerson: boolean;
}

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

export const BOT_STATUS_KEY: Record<FactoryBotStatus, AppTextKey> = {
  working: "slpcBoard.factory.bot.status.working",
  idle: "slpcBoard.factory.bot.status.idle",
  waiting: "slpcBoard.factory.bot.status.waiting",
  limited: "slpcBoard.factory.bot.status.limited",
};

export function factoryBots(
  roles: readonly SlpcChannelRole[],
  items: readonly SlpcListItem[],
  memberIds: readonly string[] = [],
  statuses: FactoryBotStatuses = NO_STATUSES,
): readonly FactoryBot[] {
  const withRole = roles.map((entry) => ({ agentId: entry.agentId, role: entry.role }));
  const withoutRole = memberIds
    .filter((agentId) => !roles.some((entry) => entry.agentId === agentId))
    .map((agentId) => ({ agentId, role: null }));
  return [...withRole, ...withoutRole].map((entry) => {
    const mine = items.filter((item) => item.assigneeAgentId === entry.agentId);
    return {
      agentId: entry.agentId,
      role: entry.role,
      status: statuses[entry.agentId] ?? "idle",
      workingOn: mine.filter((item) => item.state === "Active"),
      waitingForPerson: mine.some((item) => needsThePerson(item, statuses)),
    };
  });
}

export function canApproveAny(items: readonly SlpcListItem[]): boolean {
  return items.some((item) => awaitsApproval(item));
}

export interface FactoryActivityLine {
  agentId: string;
  itemId: number;
  itemTitle: string;
  event: SlpcActivityEvent;
  text: string;
  at: string;
}

export const ACTIVITY_EVENT_KEY: Record<SlpcActivityEvent, AppTextKey> = {
  assigned: "slpcBoard.factory.activity.event.assigned",
  state_changed: "slpcBoard.factory.activity.event.stateChanged",
  updated: "slpcBoard.factory.activity.event.updated",
  reqs_check: "slpcBoard.factory.activity.event.reqsCheck",
  review: "slpcBoard.factory.activity.event.review",
  intervention: "slpcBoard.factory.activity.event.intervention",
};

const ACTIVITY_TEXT_LIMIT = 140;

export function activityText(entry: SlpcActivity): string {
  if (entry.event === "state_changed" && entry.oldState !== null && entry.newState !== null)
    return `${entry.oldState} → ${entry.newState}`;
  const firstLine =
    markdownPlainText(entry.detail)
      .split("\n")
      .find((line) => line.trim() !== "") ?? "";
  const line = firstLine.trim();
  return line.length > ACTIVITY_TEXT_LIMIT ? `${line.slice(0, ACTIVITY_TEXT_LIMIT - 1)}…` : line;
}

export function factoryActivity(
  bots: readonly FactoryBot[],
  items: readonly SlpcListItem[],
  details: ReadonlyMap<number, SlpcItemDetail>,
): readonly FactoryActivityLine[] {
  const lines: FactoryActivityLine[] = [];
  for (const bot of bots) {
    let latest: FactoryActivityLine | null = null;
    for (const item of items) {
      if (item.assigneeAgentId !== bot.agentId) continue;
      for (const entry of details.get(item.id)?.activity ?? []) {
        if (latest !== null && Date.parse(entry.createdAt) <= Date.parse(latest.at)) continue;
        latest = {
          agentId: bot.agentId,
          itemId: item.id,
          itemTitle: item.title,
          event: entry.event,
          text: activityText(entry),
          at: entry.createdAt,
        };
      }
    }
    if (latest !== null) lines.push(latest);
  }
  return lines.sort((left, right) => Date.parse(right.at) - Date.parse(left.at));
}
