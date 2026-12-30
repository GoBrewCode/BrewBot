import { type DynamicRecord, isDynamicRecord, isString, isValueArray } from "@brewbot/contracts/runtime-values";

export type OpenFactoryRowState = "pass" | "fail" | "ask" | "skip";

export interface OpenFactoryRow {
  id: string;
  station: string;
  title: string;
  state: OpenFactoryRowState;
  evidence: readonly OpenFactoryEvidence[];
  said?: string;
  on?: string;
}

export interface OpenFactoryEvidence {
  what: string;
  file?: string;
  line?: number;
}

export interface OpenFactoryFinding {
  row: string;
  level: "problem" | "missing" | "ask" | "warn";
  id: string;
  message: string;
}

export interface OpenFactoryReport {
  rows: readonly OpenFactoryRow[];
  findings: readonly OpenFactoryFinding[];
  met: number;
  onWord: number;
  meets: boolean;
  tool?: string;
}

export const OPENFACTORY_ROW_STATES: readonly OpenFactoryRowState[] = ["pass", "fail", "ask", "skip"];

export const OPENFACTORY_FINDING_LEVELS: readonly OpenFactoryFinding["level"][] = ["problem", "missing", "ask", "warn"];

export function isOpenFactoryRowState(value: unknown): value is OpenFactoryRowState {
  return value === "pass" || value === "fail" || value === "ask" || value === "skip";
}

export function isOpenFactoryFindingLevel(value: unknown): value is OpenFactoryFinding["level"] {
  return value === "problem" || value === "missing" || value === "ask" || value === "warn";
}

function decodeEvidence(value: unknown): OpenFactoryEvidence[] {
  if (!isValueArray(value)) return [];
  return value.flatMap((entry) => {
    if (!isDynamicRecord(entry) || !isString(entry.what)) return [];
    return [
      {
        what: entry.what,
        ...(isString(entry.file) ? { file: entry.file } : {}),
        ...(typeof entry.line === "number" && Number.isInteger(entry.line) ? { line: entry.line } : {}),
      },
    ];
  });
}

function decodeRows(value: unknown): OpenFactoryRow[] {
  if (!isValueArray(value)) return [];
  return value.flatMap((entry) => {
    if (!isDynamicRecord(entry)) return [];
    const title = isString(entry.title) ? entry.title : "";
    if (title === "" || !isOpenFactoryRowState(entry.state)) return [];
    const said = isString(entry.said) ? entry.said : undefined;
    const on = isString(entry.on) ? entry.on : undefined;
    return [
      {
        id: isString(entry.id) ? entry.id : title,
        station: isString(entry.station) ? entry.station : "",
        title,
        state: entry.state,
        evidence: decodeEvidence(entry.evidence),
        ...(said === undefined ? {} : { said }),
        ...(on === undefined ? {} : { on }),
      },
    ];
  });
}

function decodeFindings(value: unknown): OpenFactoryFinding[] {
  if (!isValueArray(value)) return [];
  return value.flatMap((entry) => {
    if (!isDynamicRecord(entry) || !isString(entry.id) || !isString(entry.message)) return [];
    if (!isOpenFactoryFindingLevel(entry.level)) return [];
    return [{ row: isString(entry.row) ? entry.row : "", level: entry.level, id: entry.id, message: entry.message }];
  });
}

// The audit report passes through main as it arrived; the renderer explains it. Anything the tool
// answers beyond this shape is dropped here, so one version bump cannot crash the page.
export function decodeOpenFactoryReport(value: DynamicRecord): OpenFactoryReport {
  return {
    rows: decodeRows(value.rows),
    findings: decodeFindings(value.findings),
    met: typeof value.met === "number" ? value.met : 0,
    onWord: typeof value.onWord === "number" ? value.onWord : 0,
    meets: value.meets === true,
    ...(isString(value.tool) ? { tool: value.tool } : {}),
  };
}

export function openFactoryStationOf(row: OpenFactoryRow): string {
  return row.station === "" ? row.id : row.station;
}

export function openFactoryFindingsOf(report: OpenFactoryReport, rowId: string): OpenFactoryFinding[] {
  const levelRank = new Map(OPENFACTORY_FINDING_LEVELS.map((level, index) => [level, index] as const));
  return report.findings
    .filter((finding) => finding.row === rowId)
    .sort((left, right) => (levelRank.get(left.level) ?? 0) - (levelRank.get(right.level) ?? 0));
}

export function openFactoryEvidenceLabel(evidence: OpenFactoryEvidence): string | null {
  if (evidence.file === undefined) return null;
  return evidence.line === undefined ? evidence.file : `${evidence.file}:${evidence.line}`;
}
