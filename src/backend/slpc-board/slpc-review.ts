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
const NOTE_CHARACTERS = 2_000;
export const COMPLETED = "completed: ";
export const REWORK = "rework ";
export const FORMAL_RETURN = "formal return: ";
export const QC_PASS = "qc pass: ";
export const QC_FAIL = "qc fail: ";
export const QC_DEFECT = "qc defect";
export const QC_NO_VERDICT = "qc no verdict: ";

const REQUIREMENT_ID = /(?<![A-Za-z0-9_-])R-[A-Z0-9]+(?:-[A-Z0-9]+)*-[0-9]+(?![A-Za-z0-9_])/gu;
export const REWORK_NUMBER = /^rework ([0-9]+): /u;

export interface SlpcVerdictNote {
  readonly id: number;
  readonly result: SlpcVerdict;
  readonly giver: string;
  readonly evidence: string;
  readonly detail: string;
}

export function requirementIds(text: string): string[] {
  return [...new Set(text.match(REQUIREMENT_ID) ?? [])];
}

function systemNotes(activity: readonly SlpcActivity[], prefix: string): SlpcActivity[] {
  return activity.filter((entry) => entry.actor === SYSTEM_ACTOR && entry.detail.startsWith(prefix));
}

export function reworkNoteOf(activity: readonly SlpcActivity[]): SlpcActivity | undefined {
  return systemNotes(activity, REWORK).at(-1);
}

export function roundOf(activity: readonly SlpcActivity[]): number {
  const match = reworkNoteOf(activity)?.detail.match(REWORK_NUMBER);
  return match ? Number(match[1]) : 1;
}

export function formalReturnsOf(activity: readonly SlpcActivity[]): number {
  return systemNotes(activity, REWORK).filter((entry) =>
    entry.detail.replace(REWORK_NUMBER, "").startsWith(FORMAL_RETURN),
  ).length;
}

export function recordedAnswer(answer: string | null): string {
  const full = `${COMPLETED}${answer ?? "The member finished without a written result."}`;
  if (Array.from(full).length <= NOTE_CHARACTERS) return full;
  const ids = requirementIds(full);
  const tail =
    ids.length === 0
      ? ""
      : Array.from(`\n[named: ${ids.join(", ")}]`)
          .slice(0, NOTE_CHARACTERS / 2)
          .join("");
  return Array.from(full)
    .slice(0, NOTE_CHARACTERS - Array.from(tail).length)
    .join("")
    .concat(tail);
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
  const rest = note.detail.slice(pass ? QC_PASS.length : QC_FAIL.length);
  const split = rest.indexOf(": ");
  return {
    id: note.id,
    result: pass ? "pass" : "fail",
    giver: split < 0 ? "" : rest.slice(0, split),
    evidence: split < 0 ? rest : rest.slice(split + 2),
    detail: note.detail,
  };
}

export function currentVerdict(activity: readonly SlpcActivity[]): SlpcVerdictNote | null {
  const verdict = lastVerdict(activity);
  if (verdict === null) return null;
  const reworked = systemNotes(activity, REWORK).some((entry) => entry.id > verdict.id);
  return reworked ? null : verdict;
}

function latestAnswer(activity: readonly SlpcActivity[]): string | null {
  const since = reworkNoteOf(activity)?.id ?? 0;
  const note = systemNotes(activity, COMPLETED)
    .filter((entry) => entry.id > since)
    .at(-1);
  return note === undefined ? null : note.detail.slice(COMPLETED.length);
}

function withoutLeadingId(line: string, id: string): string {
  const text = line.trim().replace(/^[-*]\s+/u, "");
  return text.startsWith(id) ? text.slice(id.length).replace(/^[\s:.–-]+/u, "") : text;
}

export function requirementsOf(criteria: string, answer: string | null): SlpcRequirement[] {
  const named = new Set(requirementIds(answer ?? ""));
  const found = new Map<string, SlpcRequirement>();
  for (const line of criteria.split("\n")) {
    for (const id of requirementIds(line)) {
      if (!found.has(id)) found.set(id, { id, text: withoutLeadingId(line, id), covered: named.has(id) });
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
  return reviewOfItem(detail.item, detail.activity);
}

export function reviewOfItem(item: SlpcWorkItem, activity: readonly SlpcActivity[]): SlpcReview | undefined {
  if (item.channelId === null || item.goal) return undefined;
  const verdict = currentVerdict(activity)?.result ?? null;
  return {
    stage: stageOf(item, verdict),
    round: roundOf(activity),
    maxRounds: SLPC_MAX_ROUNDS,
    formalReturns: formalReturnsOf(detail.activity),
    verdict,
    requirements: requirementsOf(item.acceptanceCriteria, latestAnswer(activity)),
  };
}
