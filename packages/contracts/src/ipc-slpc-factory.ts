import { integerInRange, isBoundedString } from "./ipc-bounded-values";
import type { SlpcQueueEntry } from "./ipc-slpc-board";
import {
  SLPC_ACTIVITY_EVENTS,
  SLPC_LIMITS,
  SLPC_ROLES,
  SLPC_STAGES,
  SLPC_STATES,
  SLPC_TYPES,
  type SlpcActivityEvent,
  type SlpcPage,
  type SlpcRole,
  type SlpcStage,
  type SlpcState,
  type SlpcType,
  type SlpcWorkItem,
} from "./ipc-slpc-board";
import { type DynamicRecord, isBoolean, isDynamicRecord, isOneOf } from "./runtime-values";

export const SLPC_FACTORY_COLUMNS = ["todo", "doing", "checking", "needsYou", "done"] as const;
export type SlpcFactoryColumn = (typeof SLPC_FACTORY_COLUMNS)[number];

export const SLPC_FACTORY_RUN_STATES = ["queued", "running", "done", "failed"] as const;
export type SlpcFactoryRunState = (typeof SLPC_FACTORY_RUN_STATES)[number];

export const SLPC_FACTORY_BUCKETS = ["hour", "day"] as const;
export type SlpcFactoryBucket = (typeof SLPC_FACTORY_BUCKETS)[number];

export const SLPC_FACTORY_LIMITS = {
  activity: 20,
  detail: 280,
  points: 744,
  offsetMinutes: 840,
  time: 64,
} as const;

const APPROVAL_STATES: readonly SlpcState[] = ["New", "Accepted", "Active", "Blocked"];

export function slpcAwaitsApproval(item: SlpcWorkItem): boolean {
  return item.channelId !== null && item.approvedAt === null && !item.goal && APPROVAL_STATES.includes(item.state);
}

export function slpcFactoryColumnOf(item: SlpcWorkItem): SlpcFactoryColumn | null {
  if (item.state === "Removed" || item.goal) return null;
  if (item.state === "Closed") return "done";
  if (
    item.state === "Blocked" ||
    item.interruptedTaskId !== undefined ||
    slpcAwaitsApproval(item) ||
    item.taskOutcome === "failed" ||
    item.taskOutcome === "cancelled"
  )
    return "needsYou";
  if (item.state === "Resolved") return "checking";
  if (item.state === "Active") return "doing";
  return "todo";
}

export function slpcFactoryRunStateOf(item: SlpcWorkItem): SlpcFactoryRunState {
  if (item.taskOutcome === "failed" || item.taskOutcome === "cancelled") return "failed";
  if (item.state === "Closed") return "done";
  if (slpcAwaitsApproval(item) || item.state === "New" || item.state === "Accepted") return "queued";
  return "running";
}

export interface SlpcFactoryInput {
  channelId: string;
  dayStart?: string;
}

export interface SlpcFactoryActivity {
  itemId: number;
  itemTitle: string;
  actor: string;
  event: SlpcActivityEvent;
  oldState: SlpcState | null;
  newState: SlpcState | null;
  detail: string;
  createdAt: string;
}

export interface SlpcFactoryAgent {
  agentId: string;
  name: string;
  role: SlpcRole | null;
  lead: boolean;
  activeItemIds: number[];
  currentItemId: number | null;
  activeSince: string | null;
  lastActivity: SlpcFactoryActivity | null;
}

export interface SlpcFactoryConcurrency {
  running: number;
  limit: number | null;
  /** The approved items that wait for a free place, in order. Absent on older summaries. */
  queue?: SlpcQueueEntry[];
}

export interface SlpcFactoryUsage {
  tokens: number;
  costUsd: number | null;
}

export interface SlpcFactorySummary {
  channelId: string;
  generatedAt: string;
  agentCount: number;
  agents: SlpcFactoryAgent[];
  columns: Record<SlpcFactoryColumn, number>;
  doneToday: number;
  usage: SlpcFactoryUsage;
  runtimeMs: number;
  concurrency: SlpcFactoryConcurrency;
  activity: SlpcFactoryActivity[];
}

export interface SlpcFactorySeriesInput {
  channelId: string;
  from: string;
  to: string;
  bucket: SlpcFactoryBucket;
  utcOffsetMinutes?: number;
}

export interface SlpcFactoryPoint {
  start: string;
  created: number;
  done: number;
}

export interface SlpcFactorySeries {
  bucket: SlpcFactoryBucket;
  points: SlpcFactoryPoint[];
}

export interface SlpcFactoryRunsInput {
  channelId: string;
  state?: SlpcFactoryRunState;
  agentId?: string;
  since?: string;
  page?: number;
}

export interface SlpcFactoryRun {
  itemId: number;
  title: string;
  type: SlpcType;
  agentId: string | null;
  state: SlpcFactoryRunState;
  itemState: SlpcState;
  startedAt: string;
  finishedAt: string | null;
  runtimeMs: number;
  review: SlpcFactoryReview | null;
}

export interface SlpcFactoryReview {
  stage: SlpcStage;
  round: number;
}

export type SlpcFactoryRunPage = SlpcPage<SlpcFactoryRun>;

function hasOnly(value: DynamicRecord, keys: readonly string[]): boolean {
  return Object.keys(value).every((key) => keys.includes(key));
}

function isChannelId(value: unknown): value is string {
  return isBoundedString(value, SLPC_LIMITS.channel) && value.length > 0;
}

function isTime(value: unknown): value is string {
  return isBoundedString(value, SLPC_FACTORY_LIMITS.time) && !Number.isNaN(Date.parse(value));
}

function isOptionalTime(value: unknown): boolean {
  return value === undefined || isTime(value);
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === "string";
}

function isNullableState(value: unknown): value is SlpcState | null {
  return value === null || isOneOf(SLPC_STATES, value);
}

export function isSlpcFactoryInput(value: unknown): value is SlpcFactoryInput {
  return (
    isDynamicRecord(value) &&
    hasOnly(value, ["channelId", "dayStart"]) &&
    isChannelId(value.channelId) &&
    isOptionalTime(value.dayStart)
  );
}

export function isSlpcFactorySeriesInput(value: unknown): value is SlpcFactorySeriesInput {
  return (
    isDynamicRecord(value) &&
    hasOnly(value, ["channelId", "from", "to", "bucket", "utcOffsetMinutes"]) &&
    isChannelId(value.channelId) &&
    isTime(value.from) &&
    isTime(value.to) &&
    isOneOf(SLPC_FACTORY_BUCKETS, value.bucket) &&
    (value.utcOffsetMinutes === undefined ||
      integerInRange(value.utcOffsetMinutes, -SLPC_FACTORY_LIMITS.offsetMinutes, SLPC_FACTORY_LIMITS.offsetMinutes))
  );
}

export function isSlpcFactoryRunsInput(value: unknown): value is SlpcFactoryRunsInput {
  return (
    isDynamicRecord(value) &&
    hasOnly(value, ["channelId", "state", "agentId", "since", "page"]) &&
    isChannelId(value.channelId) &&
    (value.state === undefined || isOneOf(SLPC_FACTORY_RUN_STATES, value.state)) &&
    (value.agentId === undefined ||
      (isBoundedString(value.agentId, SLPC_LIMITS.agentId) && value.agentId.length > 0)) &&
    isOptionalTime(value.since) &&
    (value.page === undefined || integerInRange(value.page, 1, Number.MAX_SAFE_INTEGER))
  );
}

function isActivity(value: unknown): value is SlpcFactoryActivity {
  return (
    isDynamicRecord(value) &&
    typeof value.itemId === "number" &&
    typeof value.itemTitle === "string" &&
    typeof value.actor === "string" &&
    isOneOf(SLPC_ACTIVITY_EVENTS, value.event) &&
    isNullableState(value.oldState) &&
    isNullableState(value.newState) &&
    typeof value.detail === "string" &&
    typeof value.createdAt === "string"
  );
}

function isAgent(value: unknown): value is SlpcFactoryAgent {
  return (
    isDynamicRecord(value) &&
    typeof value.agentId === "string" &&
    typeof value.name === "string" &&
    (value.role === null || isOneOf(SLPC_ROLES, value.role)) &&
    isBoolean(value.lead) &&
    Array.isArray(value.activeItemIds) &&
    value.activeItemIds.every((id: unknown) => typeof id === "number") &&
    (value.currentItemId === null || typeof value.currentItemId === "number") &&
    isNullableString(value.activeSince) &&
    (value.lastActivity === null || isActivity(value.lastActivity))
  );
}

export function isSlpcFactorySummary(value: unknown): value is SlpcFactorySummary {
  if (!isDynamicRecord(value)) return false;
  const { columns, usage, concurrency } = value;
  return (
    typeof value.channelId === "string" &&
    typeof value.generatedAt === "string" &&
    typeof value.agentCount === "number" &&
    Array.isArray(value.agents) &&
    value.agents.every(isAgent) &&
    isDynamicRecord(columns) &&
    SLPC_FACTORY_COLUMNS.every((column) => typeof columns[column] === "number") &&
    typeof value.doneToday === "number" &&
    isDynamicRecord(usage) &&
    typeof usage.tokens === "number" &&
    (usage.costUsd === null || typeof usage.costUsd === "number") &&
    typeof value.runtimeMs === "number" &&
    isDynamicRecord(concurrency) &&
    typeof concurrency.running === "number" &&
    (concurrency.limit === null || typeof concurrency.limit === "number") &&
    (concurrency.queue === undefined || Array.isArray(concurrency.queue)) &&
    Array.isArray(value.activity) &&
    value.activity.every(isActivity)
  );
}

export function isSlpcFactorySeries(value: unknown): value is SlpcFactorySeries {
  return (
    isDynamicRecord(value) &&
    isOneOf(SLPC_FACTORY_BUCKETS, value.bucket) &&
    Array.isArray(value.points) &&
    value.points.every(
      (point: unknown) =>
        isDynamicRecord(point) &&
        typeof point.start === "string" &&
        typeof point.created === "number" &&
        typeof point.done === "number",
    )
  );
}

export function isSlpcFactoryRunPage(value: unknown): value is SlpcFactoryRunPage {
  return (
    isDynamicRecord(value) &&
    Array.isArray(value.items) &&
    value.items.every(
      (run: unknown) =>
        isDynamicRecord(run) &&
        typeof run.itemId === "number" &&
        typeof run.title === "string" &&
        isOneOf(SLPC_TYPES, run.type) &&
        isNullableString(run.agentId) &&
        isOneOf(SLPC_FACTORY_RUN_STATES, run.state) &&
        isOneOf(SLPC_STATES, run.itemState) &&
        typeof run.startedAt === "string" &&
        isNullableString(run.finishedAt) &&
        typeof run.runtimeMs === "number" &&
        (run.review === null ||
          (isDynamicRecord(run.review) &&
            isOneOf(SLPC_STAGES, run.review.stage) &&
            typeof run.review.round === "number")),
    ) &&
    typeof value.total === "number" &&
    typeof value.page === "number"
  );
}
