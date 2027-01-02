import { isIdentifier } from "./ipc-bounded-values";
import { isDynamicRecord, isNumber, isOneOf, isString } from "./runtime-values";

export const PROJECT_CELL_LIMIT = 600;
export const PROJECT_NEED_LIMIT = 20;
export const PROJECT_PLAN_ITEM_LIMIT = 20;
export const PROJECT_CELL_KINDS = ["commit", "running", "open", "error"] as const;
export type ProjectCellKind = (typeof PROJECT_CELL_KINDS)[number];

export const PROJECT_TEST_STATES = ["passed", "failed", "running", "none", "unavailable"] as const;
export type ProjectTestState = (typeof PROJECT_TEST_STATES)[number];

export const PROJECT_FILE_KINDS = ["added", "deleted", "modified", "renamed", "copied"] as const;
export type ProjectFileKind = (typeof PROJECT_FILE_KINDS)[number];

export const PROJECT_TASK_COLUMNS = ["todo", "doing", "needsYou", "done"] as const;
export type ProjectTaskColumn = (typeof PROJECT_TASK_COLUMNS)[number];

export const PROJECT_TASK_STEPS = [
  "notApproved",
  "queued",
  "starting",
  "working",
  "inReview",
  "ready",
  "stopped",
  "blocked",
  "done",
] as const;
export type ProjectTaskStep = (typeof PROJECT_TASK_STEPS)[number];

export interface ProjectTaskProgress {
  itemId: number;
  column: ProjectTaskColumn;
  step: ProjectTaskStep;
  reason: string | null;
  position: number | null;
  round: number;
  added: number | null;
  removed: number | null;
  reviewable: boolean;
  tokens: number | null;
  costUsd: number | null;
}

export interface ProjectAgentLoad {
  agentId: string;
  running: number;
  needsYou: number;
}

export interface ProjectNeed {
  itemId: number;
  title: string;
  agentId: string | null;
  step: ProjectTaskStep;
  reason: string | null;
  reviewable: boolean;
}

export interface ProjectPlanItem {
  itemId: number;
  title: string;
  updatedAt: string;
}

export interface ProjectOverview {
  channelId: string;
  agentIds: string[];
  leadAgentId: string | null;
  running: number;
  needsYou: number;
  agents: ProjectAgentLoad[];
  needs: ProjectNeed[];
  planItems: ProjectPlanItem[];
  planTotal: number;
  doing: string | null;
  commitsToday: number | null;
  doneToday: number | null;
  criteria: { met: number; total: number } | null;
}

export interface ProjectActivityInput {
  channelId: string;
}

export interface ProjectCell {
  id: string;
  kind: ProjectCellKind;
  agentId: string;
  itemId: number;
  itemTitle: string;
  at: string;
  sha: string | null;
  subject: string | null;
  added: number | null;
  removed: number | null;
}

export const PROJECT_PLAN_DIFFICULTIES = ["light", "medium", "heavy"] as const;

export interface ProjectPlannedTask {
  itemId: number;
  difficulty: (typeof PROJECT_PLAN_DIFFICULTIES)[number];
  files: string[];
  dependsOn: number[];
}

export interface ProjectPlanFailure {
  goalId: number;
  reason: string;
}

export interface ProjectReplanInput {
  channelId: string;
  goalId: number;
  message: string;
}

export interface ProjectActivity {
  channelId: string;
  tasks: ProjectTaskProgress[];
  plan: ProjectPlannedTask[];
  planFailures: ProjectPlanFailure[];
  running: number;
  threadLimit: number;
  commits24h: number;
  doneToday: number;
  hourly: number[];
  daily: number[];
  cells: ProjectCell[];
}

export interface ProjectReviewInput {
  channelId: string;
  itemId: number;
}

export interface ProjectReviewFile {
  path: string;
  oldPath: string | null;
  kind: ProjectFileKind;
  added: number;
  removed: number;
  binary: boolean;
  tooLarge: boolean;
  patch: string;
}

export interface ProjectReviewCommit {
  sha: string;
  title: string;
  time: string;
  added: number;
  removed: number;
  byPerson: boolean;
}

export interface ProjectReviewCriterion {
  text: string;
  met: boolean | null;
  evidence: string | null;
}

export interface ProjectReview {
  channelId: string;
  itemId: number;
  title: string;
  agentId: string;
  branch: string;
  mainBranch: string;
  headSha: string;
  hasRemote: boolean;
  conflictFiles: string[] | null;
  tests: { state: ProjectTestState; log: string | null };
  reviewerAgentId: string | null;
  comments: string[];
  criteria: ProjectReviewCriterion[];
  files: ProjectReviewFile[];
  commits: ProjectReviewCommit[];
  tokens: number | null;
  costUsd: number | null;
  blocked: string | null;
  error: string | null;
  copyKept: boolean;
}

export interface ProjectApproveInput extends ProjectReviewInput {
  headSha: string;
}

export type ProjectTaskActionInput = ProjectReviewInput;

export interface ProjectSendBackInput extends ProjectReviewInput {
  reason: string;
  rule?: string;
}

export interface ProjectFileInput extends ProjectReviewInput {
  path: string;
}

export interface ProjectFileText {
  text: string;
  hash: string;
}

export interface ProjectFileEdit extends ProjectFileText {
  path: string;
}

export interface ProjectSaveFilesInput extends ProjectReviewInput {
  headSha: string;
  files: ProjectFileEdit[];
}

export function isProjectFileText(value: unknown): value is ProjectFileText {
  return isDynamicRecord(value) && isString(value.text) && isString(value.hash);
}

export function isProjectFileList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(isString);
}

export interface ProjectWorktreeSize {
  bytes: number;
}

export function isProjectWorktreeSize(value: unknown): value is ProjectWorktreeSize {
  return isDynamicRecord(value) && isNumber(value.bytes);
}

const nullable =
  <T>(check: (value: unknown) => value is T) =>
  (value: unknown): value is T | null =>
    value === null || check(value);
const isText = nullable(isString);
const isCount = nullable(isNumber);
const isFlag = (value: unknown): value is boolean => typeof value === "boolean";
const listOf =
  <T>(check: (value: unknown) => value is T) =>
  (value: unknown): value is T[] =>
    Array.isArray(value) && value.every(check);

function isCriteria(value: unknown): value is { met: number; total: number } {
  return isDynamicRecord(value) && isNumber(value.met) && isNumber(value.total);
}

function isAgentLoad(value: unknown): value is ProjectAgentLoad {
  return isDynamicRecord(value) && isString(value.agentId) && isNumber(value.running) && isNumber(value.needsYou);
}

function isProjectNeed(value: unknown): value is ProjectNeed {
  return (
    isDynamicRecord(value) &&
    isNumber(value.itemId) &&
    isString(value.title) &&
    isText(value.agentId) &&
    isOneOf(PROJECT_TASK_STEPS, value.step) &&
    isText(value.reason) &&
    isFlag(value.reviewable)
  );
}

function isPlanItem(value: unknown): value is ProjectPlanItem {
  return isDynamicRecord(value) && isNumber(value.itemId) && isString(value.title) && isString(value.updatedAt);
}

function isProjectTask(value: unknown): value is ProjectTaskProgress {
  return (
    isDynamicRecord(value) &&
    isNumber(value.itemId) &&
    isOneOf(PROJECT_TASK_COLUMNS, value.column) &&
    isOneOf(PROJECT_TASK_STEPS, value.step) &&
    isText(value.reason) &&
    nullable(isNumber)(value.position) &&
    isNumber(value.round) &&
    isCount(value.added) &&
    isCount(value.removed) &&
    isFlag(value.reviewable) &&
    nullable(isNumber)(value.tokens) &&
    nullable(isNumber)(value.costUsd)
  );
}

export function isProjectOverview(value: unknown): value is ProjectOverview {
  return (
    isDynamicRecord(value) &&
    isIdentifier(value.channelId) &&
    listOf(isString)(value.agentIds) &&
    isText(value.leadAgentId) &&
    isNumber(value.running) &&
    isNumber(value.needsYou) &&
    listOf(isAgentLoad)(value.agents) &&
    listOf(isProjectNeed)(value.needs) &&
    value.needs.length <= PROJECT_NEED_LIMIT &&
    listOf(isPlanItem)(value.planItems) &&
    value.planItems.length <= PROJECT_PLAN_ITEM_LIMIT &&
    isNumber(value.planTotal) &&
    isText(value.doing) &&
    isCount(value.commitsToday) &&
    isCount(value.doneToday) &&
    nullable(isCriteria)(value.criteria)
  );
}

export const isProjectOverviewList = listOf(isProjectOverview);

function isProjectCell(value: unknown): value is ProjectCell {
  return (
    isDynamicRecord(value) &&
    isString(value.id) &&
    isOneOf(PROJECT_CELL_KINDS, value.kind) &&
    isString(value.agentId) &&
    isNumber(value.itemId) &&
    isString(value.itemTitle) &&
    isString(value.at) &&
    isText(value.sha) &&
    isText(value.subject) &&
    isCount(value.added) &&
    isCount(value.removed)
  );
}

export function isProjectActivity(value: unknown): value is ProjectActivity {
  return (
    isDynamicRecord(value) &&
    isIdentifier(value.channelId) &&
    isNumber(value.running) &&
    isNumber(value.threadLimit) &&
    isNumber(value.commits24h) &&
    isNumber(value.doneToday) &&
    listOf(isNumber)(value.hourly) &&
    listOf(isNumber)(value.daily) &&
    listOf(isProjectCell)(value.cells) &&
    listOf(isProjectTask)(value.tasks)
  );
}

function isReviewFile(value: unknown): value is ProjectReviewFile {
  return (
    isDynamicRecord(value) &&
    isString(value.path) &&
    isText(value.oldPath) &&
    isOneOf(PROJECT_FILE_KINDS, value.kind) &&
    isNumber(value.added) &&
    isNumber(value.removed) &&
    isFlag(value.binary) &&
    isFlag(value.tooLarge) &&
    isString(value.patch)
  );
}

function isReviewCommit(value: unknown): value is ProjectReviewCommit {
  return (
    isDynamicRecord(value) &&
    isString(value.sha) &&
    isString(value.title) &&
    isString(value.time) &&
    isNumber(value.added) &&
    isNumber(value.removed) &&
    isFlag(value.byPerson)
  );
}

function isReviewCriterion(value: unknown): value is ProjectReviewCriterion {
  return isDynamicRecord(value) && isString(value.text) && nullable(isFlag)(value.met) && isText(value.evidence);
}

export function isProjectReview(value: unknown): value is ProjectReview {
  return (
    isDynamicRecord(value) &&
    isIdentifier(value.channelId) &&
    isNumber(value.itemId) &&
    isString(value.title) &&
    isString(value.agentId) &&
    isString(value.branch) &&
    isString(value.mainBranch) &&
    isString(value.headSha) &&
    isFlag(value.hasRemote) &&
    nullable(listOf(isString))(value.conflictFiles) &&
    isDynamicRecord(value.tests) &&
    isOneOf(PROJECT_TEST_STATES, value.tests.state) &&
    isText(value.tests.log) &&
    isText(value.reviewerAgentId) &&
    listOf(isString)(value.comments) &&
    listOf(isReviewCriterion)(value.criteria) &&
    listOf(isReviewFile)(value.files) &&
    listOf(isReviewCommit)(value.commits) &&
    isCount(value.tokens) &&
    isCount(value.costUsd) &&
    isText(value.blocked) &&
    isText(value.error) &&
    isFlag(value.copyKept)
  );
}
