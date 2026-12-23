import {
  SLPC_MAX_ROUNDS,
  type SlpcActivity,
  type SlpcItemDetail,
  type SlpcRequirement,
  type SlpcReview,
  type SlpcStage,
  type SlpcVerdict,
  type SlpcWorkItem,
} from "./slpc-schema";

export const SYSTEM_ACTOR = "BrewBot";
export const NOTE_CHARACTERS = 2_000;
export const COMPLETED = "completed: ";
export const REWORK = "rework ";
export const QC_PASS = "qc pass: ";
export const QC_FAIL = "qc fail: ";
export const QC_NO_VERDICT = "qc no verdict: ";

const REQUIREMENT_ID = /(?<![A-Za-z0-9_-])R-[A-Z0-9]+(?:-[A-Z0-9]+)*-[0-9]+(?![A-Za-z0-9_])/gu;

export interface SlpcVerdictNote {
  readonly id: number;
  readonly result: SlpcVerdict;
  readonly evidence: string;
  readonly detail: string;
}

export function requirementIds(text: string): string[] {
  return [...new Set(text.match(REQUIREMENT_ID) ?? [])];
}

function systemNotes(activity: readonly SlpcActivity[], prefix: string): SlpcActivity[] {
  return activity.filter((entry) => entry.actor === SYSTEM_ACTOR && entry.detail.startsWith(prefix));
}

export function roundOf(activity: readonly SlpcActivity[]): number {
  return systemNotes(activity, REWORK).length + 1;
}

function resolvedId(activity: readonly SlpcActivity[]): number | null {
  return activity.filter((entry) => entry.newState === "Resolved").at(-1)?.id ?? null;
}

export function lastVerdict(activity: readonly SlpcActivity[]): SlpcVerdictNote | null {
  const since = resolvedId(activity);
  if (since === null) return null;
  const note = activity
    .filter(
      (entry) =>
        entry.id > since &&
        entry.actor === SYSTEM_ACTOR &&
        (entry.detail.startsWith(QC_PASS) || entry.detail.startsWith(QC_FAIL)),
    )
    .at(-1);
  if (note === undefined) return null;
  const pass = note.detail.startsWith(QC_PASS);
  const prefix = pass ? QC_PASS : QC_FAIL;
  return {
    id: note.id,
    result: pass ? "pass" : "fail",
    evidence: note.detail.slice(prefix.length),
    detail: note.detail,
  };
}

export function currentVerdict(activity: readonly SlpcActivity[]): SlpcVerdictNote | null {
  const verdict = lastVerdict(activity);
  if (verdict === null) return null;
  const reworked = systemNotes(activity, REWORK).some((entry) => entry.id > verdict.id);
  return reworked ? null : verdict;
}

export function latestAnswer(activity: readonly SlpcActivity[]): string | null {
  const note = systemNotes(activity, COMPLETED).at(-1);
  return note === undefined ? null : note.detail.slice(COMPLETED.length);
}

export function requirementsOf(criteria: string, answer: string | null): SlpcRequirement[] {
  const named = new Set(requirementIds(answer ?? ""));
  const found = new Map<string, SlpcRequirement>();
  for (const line of criteria.split("\n")) {
    for (const id of requirementIds(line)) {
      if (!found.has(id)) found.set(id, { id, text: line.trim(), covered: named.has(id) });
    }
  }
  return [...found.values()];
}

export function missingRequirements(criteria: string, answer: string): string[] {
  return requirementsOf(criteria, answer)
    .filter((entry) => !entry.covered)
    .map((entry) => entry.id);
}

function stageOf(item: SlpcWorkItem, verdict: SlpcVerdict | null): SlpcStage {
  if (item.state === "Closed" || item.state === "Removed") return "done";
  if (item.approvedAt === null) return "approve";
  if (item.state === "Blocked") return "blocked";
  if (item.state === "Resolved") {
    if (verdict === "pass") return "lead";
    return verdict === "fail" ? "blocked" : "qc";
  }
  return "work";
}

export function reviewOf(detail: SlpcItemDetail): SlpcReview | undefined {
  const item = detail.item;
  if (item.channelId === null || item.goal) return undefined;
  const verdict = currentVerdict(detail.activity)?.result ?? null;
  return {
    stage: stageOf(item, verdict),
    round: roundOf(detail.activity),
    maxRounds: SLPC_MAX_ROUNDS,
    verdict,
    requirements: requirementsOf(item.acceptanceCriteria, latestAnswer(detail.activity)),
  };
}
