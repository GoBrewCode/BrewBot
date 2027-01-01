import { posix } from "node:path";
import type { ProjectModels } from "@brewbot/contracts/ipc";
import { type DynamicRecord, isDynamicRecord } from "@brewbot/contracts/runtime-values";
import { sourceText } from "@brewbot/i18n/source";

export const PLAN_TASK_LIMIT = 12;
export const PROJECT_DIFFICULTIES = ["light", "medium", "heavy"] as const;
export type ProjectDifficulty = (typeof PROJECT_DIFFICULTIES)[number];

export interface PlannedTask {
  id: string;
  title: string;
  description: string;
  criteria: string;
  assigneeAgentId: string;
  difficulty: ProjectDifficulty;
  files: string[];
  dependsOn: string[];
}

export class PlanError extends Error {}

const TEXT_LIMIT = 4000;
const ID_LIMIT = 64;
const PATH_LIMIT = 1000;
const REVIEW_CRITERIA_LIMIT = 50;

function fail(message: string): never {
  throw new PlanError(message);
}

function isDifficulty(value: unknown): value is ProjectDifficulty {
  return PROJECT_DIFFICULTIES.some((difficulty) => difficulty === value);
}

function textOf(value: unknown, limit: number, id: string, field: string): string {
  if (typeof value !== "string" || value.trim() === "" || value.length > limit)
    fail(sourceText("error.projects.planFieldInvalid", { id, field }));
  return value.trim();
}

function pathOf(value: unknown, id: string): string {
  if (typeof value !== "string") fail(sourceText("error.projects.planFieldInvalid", { id, field: "files" }));
  const path = posix.normalize(value.trim().replace(/\\/g, "/"));
  if (
    path === "" ||
    path === "." ||
    path.startsWith("/") ||
    path === ".." ||
    path.startsWith("../") ||
    path.includes("\0") ||
    path.length > PATH_LIMIT
  )
    fail(sourceText("error.projects.planPath", { path: String(value) }));
  return path;
}

function listOf<T>(value: unknown, id: string, field: string, read: (item: unknown) => T): T[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) fail(sourceText("error.projects.planListField", { id, field }));
  return value.map(read);
}

function reaches(edges: ReadonlyMap<string, readonly string[]>, from: string, to: string): boolean {
  const seen = new Set<string>();
  const stack = [from];
  while (stack.length > 0) {
    const current = stack.pop() ?? "";
    if (current === to) return true;
    if (seen.has(current)) continue;
    seen.add(current);
    stack.push(...(edges.get(current) ?? []));
  }
  return false;
}

function jsonObjectOf(reply: string, noObject: string): DynamicRecord {
  const start = reply.indexOf("{");
  const end = reply.lastIndexOf("}");
  if (start < 0 || end < start) fail(noObject);
  let parsed: unknown;
  try {
    parsed = JSON.parse(reply.slice(start, end + 1));
  } catch {
    fail(sourceText("error.projects.planInvalidJson"));
  }
  if (!isDynamicRecord(parsed)) fail(noObject);
  return parsed;
}

export function parsePlan(reply: string, members: readonly string[]): PlannedTask[] {
  const parsed = jsonObjectOf(reply, sourceText("error.projects.planNotJson"));
  if (!Array.isArray(parsed.tasks)) fail(sourceText("error.projects.planNoTasks"));
  const raw = parsed.tasks;
  if (raw.length < 1 || raw.length > PLAN_TASK_LIMIT)
    fail(sourceText("error.projects.planTaskCount", { max: PLAN_TASK_LIMIT }));
  const tasks: PlannedTask[] = raw.map((entry, index) => {
    if (!isDynamicRecord(entry)) fail(sourceText("error.projects.planTaskNotObject", { index: index + 1 }));
    const id = textOf(entry.id, ID_LIMIT, String(index + 1), "id");
    const assigneeAgentId = textOf(entry.assignee, ID_LIMIT, id, "assignee");
    if (!members.includes(assigneeAgentId)) fail(sourceText("error.projects.planAssignee", { id }));
    if (!isDifficulty(entry.difficulty)) fail(sourceText("error.projects.planDifficulty", { id }));
    return {
      id,
      title: textOf(entry.title, ID_LIMIT * 2, id, "title"),
      description: textOf(entry.description, TEXT_LIMIT, id, "description"),
      criteria: textOf(entry.criteria, TEXT_LIMIT, id, "criteria"),
      assigneeAgentId,
      difficulty: entry.difficulty,
      files: [...new Set(listOf(entry.files, id, "files", (file) => pathOf(file, id)))],
      dependsOn: listOf(entry.dependsOn, id, "dependsOn", (item) => textOf(item, ID_LIMIT, id, "dependsOn")),
    };
  });
  const ids = new Set(tasks.map((task) => task.id));
  if (ids.size !== tasks.length) fail(sourceText("error.projects.planDuplicateId"));
  for (const task of tasks)
    for (const dependency of task.dependsOn) {
      if (!ids.has(dependency)) fail(sourceText("error.projects.planUnknownDependency", { id: task.id, dependency }));
      if (dependency === task.id) fail(sourceText("error.projects.planSelfDependency", { id: task.id }));
    }
  const edges = new Map(tasks.map((task) => [task.id, task.dependsOn]));
  for (const task of tasks)
    if (task.dependsOn.some((dependency) => reaches(edges, dependency, task.id)))
      fail(sourceText("error.projects.planCycle", { id: task.id }));
  for (let i = 0; i < tasks.length; i += 1)
    for (let j = i + 1; j < tasks.length; j += 1) {
      const first = tasks[i];
      const second = tasks[j];
      if (!first || !second) continue;
      if (!first.files.some((file) => second.files.includes(file))) continue;
      if (reaches(edges, second.id, first.id) || reaches(edges, first.id, second.id)) continue;
      second.dependsOn.push(first.id);
      edges.set(second.id, second.dependsOn);
    }
  return tasks;
}

export interface ReviewCriterion {
  text: string;
  met: boolean;
  evidence: string;
}

export interface ReviewReport {
  verdict: "pass" | "fail";
  summary: string;
  criteria: ReviewCriterion[];
}

export function parseReview(reply: string): ReviewReport {
  const parsed = jsonObjectOf(reply, sourceText("error.projects.reviewNotJson"));
  function invalid(field: string): never {
    fail(sourceText("error.projects.reviewInvalid", { field }));
  }
  if (parsed.verdict !== "pass" && parsed.verdict !== "fail") invalid("verdict");
  if (typeof parsed.summary !== "string" || parsed.summary.length > TEXT_LIMIT) invalid("summary");
  if (!Array.isArray(parsed.criteria) || parsed.criteria.length === 0 || parsed.criteria.length > REVIEW_CRITERIA_LIMIT)
    invalid("criteria");
  const criteria = parsed.criteria.map((entry): ReviewCriterion => {
    if (!isDynamicRecord(entry)) invalid("criteria");
    if (typeof entry.text !== "string" || entry.text.trim() === "") invalid("criteria.text");
    if (typeof entry.met !== "boolean") invalid("criteria.met");
    if (typeof entry.evidence !== "string" || entry.evidence.length > TEXT_LIMIT) invalid("criteria.evidence");
    return { text: entry.text.trim(), met: entry.met, evidence: entry.evidence.trim() };
  });
  return { verdict: parsed.verdict, summary: parsed.summary.trim(), criteria };
}

export interface RunCandidate {
  itemId: string;
  agentId: string;
  approvedAt: string;
  dependsOn: readonly string[];
  files: readonly string[];
}

export interface RunHold {
  itemId: string;
  reason: string;
  position: number | null;
}

export interface StartInput {
  readonly candidates: readonly RunCandidate[];
  readonly done: ReadonlySet<string>;
  readonly busyFiles: ReadonlyMap<string, string>;
  readonly openCount: number;
  readonly limit: number;
  readonly openByAgent: ReadonlyMap<string, number>;
  readonly oneTurnAgents: ReadonlySet<string>;
}

export function planStarts(input: StartInput): { start: RunCandidate[]; holds: RunHold[] } {
  const start: RunCandidate[] = [];
  const holds: RunHold[] = [];
  const claimed = new Map(input.busyFiles);
  const agentOpen = new Map(input.openByAgent);
  const capacity: RunCandidate[] = [];
  let open = input.openCount;
  for (const candidate of input.candidates) {
    const missing = candidate.dependsOn.find((dependency) => !input.done.has(dependency));
    if (missing !== undefined) {
      holds.push({
        itemId: candidate.itemId,
        reason: sourceText("error.projects.holdDependency", { task: missing }),
        position: null,
      });
      continue;
    }
    const clash = candidate.files.find((file) => claimed.has(file));
    if (clash !== undefined) {
      holds.push({
        itemId: candidate.itemId,
        reason: sourceText("error.projects.holdShares", { path: clash, task: claimed.get(clash) ?? "" }),
        position: null,
      });
      continue;
    }
    if (input.oneTurnAgents.has(candidate.agentId) && (agentOpen.get(candidate.agentId) ?? 0) > 0) {
      holds.push({ itemId: candidate.itemId, reason: sourceText("error.projects.holdOneTurn"), position: null });
      continue;
    }
    if (open >= input.limit) {
      capacity.push(candidate);
      continue;
    }
    start.push(candidate);
    open += 1;
    agentOpen.set(candidate.agentId, (agentOpen.get(candidate.agentId) ?? 0) + 1);
    for (const file of candidate.files) claimed.set(file, candidate.itemId);
  }
  for (const [index, candidate] of capacity.entries())
    holds.push({
      itemId: candidate.itemId,
      reason: sourceText("error.projects.holdLimit", { limit: input.limit, place: index + 1 }),
      position: index + 1,
    });
  return { start, holds };
}

export function offLead(tasks: PlannedTask[], leadAgentId: string | null, members: readonly string[]): PlannedTask[] {
  const fallback = members.find((id) => id !== leadAgentId);
  if (leadAgentId === null || fallback === undefined) return tasks;
  return tasks.map((task) => (task.assigneeAgentId === leadAgentId ? { ...task, assigneeAgentId: fallback } : task));
}

export function modelFor(
  difficulty: ProjectDifficulty,
  models: ProjectModels,
  cheaper: string | null,
): { model: string | null; source: "project" | "cheaper" | "bot" } {
  const chosen = models[difficulty];
  if (chosen !== null) return { model: chosen, source: "project" };
  if (difficulty !== "heavy" && cheaper !== null) return { model: cheaper, source: "cheaper" };
  return { model: null, source: "bot" };
}
