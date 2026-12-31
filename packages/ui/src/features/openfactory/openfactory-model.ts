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
  own?: boolean;
}

export interface OpenFactoryEvidence {
  what: string;
  file?: string;
  line?: number;
}

export interface OpenFactoryFinding {
  row: string;
  level: "problem" | "missing" | "ask" | "warn" | "info";
  id: string;
  message: string;
  file?: string;
  line?: number;
}

export interface OpenFactoryDepartment {
  id: string;
  title: string;
  rows: readonly OpenFactoryRow[];
  findings: readonly OpenFactoryFinding[];
  met: number;
  onWord: number;
  meets: boolean;
}

export interface OpenFactoryReport {
  rows: readonly OpenFactoryRow[];
  findings: readonly OpenFactoryFinding[];
  met: number;
  onWord: number;
  meets: boolean;
  tool?: string;
  departments: readonly OpenFactoryDepartment[];
  standardWithout: readonly string[];
}

export const OPENFACTORY_ROW_STATES: readonly OpenFactoryRowState[] = ["pass", "fail", "ask", "skip"];

export const OPENFACTORY_FINDING_LEVELS: readonly OpenFactoryFinding["level"][] = [
  "problem",
  "missing",
  "ask",
  "warn",
  "info",
];

export function isOpenFactoryRowState(value: unknown): value is OpenFactoryRowState {
  return value === "pass" || value === "fail" || value === "ask" || value === "skip";
}

export function isOpenFactoryFindingLevel(value: unknown): value is OpenFactoryFinding["level"] {
  return value === "problem" || value === "missing" || value === "ask" || value === "warn" || value === "info";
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
        ...(entry.own === true ? { own: true } : {}),
      },
    ];
  });
}

function decodeFindings(value: unknown): OpenFactoryFinding[] {
  if (!isValueArray(value)) return [];
  return value.flatMap((entry) => {
    if (!isDynamicRecord(entry) || !isString(entry.id) || !isString(entry.message)) return [];
    if (!isOpenFactoryFindingLevel(entry.level)) return [];
    return [
      {
        row: isString(entry.row) ? entry.row : "",
        level: entry.level,
        id: entry.id,
        message: entry.message,
        ...(isString(entry.file) ? { file: entry.file } : {}),
        ...(typeof entry.line === "number" && Number.isInteger(entry.line) ? { line: entry.line } : {}),
      },
    ];
  });
}

function decodeDepartments(value: unknown): OpenFactoryDepartment[] {
  if (!isValueArray(value)) return [];
  return value.flatMap((entry) => {
    if (!isDynamicRecord(entry) || !isString(entry.id) || !isString(entry.title)) return [];
    if (typeof entry.met !== "number" || typeof entry.meets !== "boolean") return [];
    return [
      {
        id: entry.id,
        title: entry.title,
        rows: decodeRows(entry.rows),
        findings: decodeFindings(entry.findings),
        met: entry.met,
        onWord: typeof entry.onWord === "number" ? entry.onWord : 0,
        meets: entry.meets,
      },
    ];
  });
}

// The audit report passes through main as it arrived; the renderer explains it. Anything the tool
// answers beyond this shape is dropped here, so one version bump cannot crash the page.
export function decodeOpenFactoryReport(value: DynamicRecord): OpenFactoryReport {
  const standard =
    isDynamicRecord(value.facts) && isDynamicRecord(value.facts.standard) && isValueArray(value.facts.standard.without)
      ? value.facts.standard.without.filter(isString)
      : [];
  return {
    rows: decodeRows(value.rows),
    findings: decodeFindings(value.findings),
    met: typeof value.met === "number" ? value.met : 0,
    onWord: typeof value.onWord === "number" ? value.onWord : 0,
    meets: value.meets === true,
    ...(isString(value.tool) ? { tool: value.tool } : {}),
    departments: decodeDepartments(value.departments),
    standardWithout: standard,
  };
}

export function openFactoryStationOf(row: OpenFactoryRow): string {
  return row.station === "" ? row.id : row.station;
}

export function openFactoryFindingsOf(
  report: OpenFactoryReport,
  rowId: string,
  said: string | undefined,
): OpenFactoryFinding[] {
  const levelRank = new Map(OPENFACTORY_FINDING_LEVELS.map((level, index) => [level, index] as const));
  // The official text view hides the gap findings that the team's answer covers (src/report.mjs, rowsOf).
  return report.findings
    .filter((finding) => finding.row === rowId)
    .filter((finding) => !(said !== undefined && (finding.level === "missing" || finding.level === "ask")))
    .sort((left, right) => (levelRank.get(left.level) ?? 0) - (levelRank.get(right.level) ?? 0));
}

export function openFactoryEvidenceLabel(evidence: OpenFactoryEvidence): string | null {
  if (evidence.file === undefined) return null;
  return evidence.line === undefined ? evidence.file : `${evidence.file}:${evidence.line}`;
}

export function openFactoryFindingLabel(finding: OpenFactoryFinding): string | null {
  if (finding.file === undefined) return null;
  return finding.line === undefined ? finding.file : `${finding.file}:${finding.line}`;
}

// "What to fix first", the order of the official next() (src/report.mjs): findings of rows that
// failed or ask, problem before missing before ask, warnings and notes never, at most eight.
export function openFactoryNext(report: Pick<OpenFactoryReport, "rows" | "findings">): OpenFactoryFinding[] {
  const stateOf = new Map(report.rows.map((row) => [row.id, row.state] as const));
  const open = report.findings.filter((finding) => ["fail", "ask"].includes(stateOf.get(finding.row) ?? ""));
  const order: OpenFactoryFinding["level"][] = ["problem", "missing", "ask"];
  return order.flatMap((level) => open.filter((finding) => finding.level === level)).slice(0, 8);
}
