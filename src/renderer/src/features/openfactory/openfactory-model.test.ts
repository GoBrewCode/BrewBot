import {
  decodeOpenFactoryReport,
  type OpenFactoryReport,
  openFactoryFindingsOf,
  openFactoryNext,
} from "@brewbot/ui/features/openfactory/openfactory-model";
import { describe, expect, it } from "vitest";

function reportWith(rows: unknown[], findings: unknown[]): OpenFactoryReport {
  return decodeOpenFactoryReport({ rows, findings, met: 1, onWord: 0, meets: false, tool: "1.30.0" });
}

describe("R-OFU-02 OpenFactory report decode", () => {
  it("R-OFU-02 keeps the nine rows with pass, fail, ask and skip, and drops broken entries", () => {
    const report = reportWith(
      [
        { station: "find", id: "upkeep", title: "Upkeep", state: "ask", evidence: [] },
        {
          station: "build",
          id: "principles",
          title: "Principles",
          state: "fail",
          evidence: [{ what: "file", file: "AGENTS.md", line: 12 }],
        },
        { station: "build", id: "safety", title: "Safety", state: "pass", evidence: [] },
        { station: "ship", id: "merge", title: "Merge", state: "skip", evidence: [] },
        { station: "bad", id: "broken", title: "Broken", state: "exploded", evidence: [] },
        { station: "bad", id: "titleless", state: "pass", evidence: [] },
      ],
      [],
    );
    expect(report.rows.map((row) => row.state)).toEqual(["ask", "fail", "pass", "skip"]);
    expect(report.rows[1]?.evidence).toEqual([{ what: "file", file: "AGENTS.md", line: 12 }]);
  });

  it("R-OFU-02 sorts findings problem before missing, ask and warn", () => {
    const report = reportWith(
      [{ id: "row", title: "Row", state: "fail", evidence: [] }],
      [
        { row: "row", level: "warn", id: "w", message: "w" },
        { row: "row", level: "missing", id: "m", message: "m" },
        { row: "row", level: "problem", id: "p", message: "p" },
        { row: "other", level: "problem", id: "o", message: "o" },
      ],
    );
    expect(openFactoryFindingsOf(report, "row", undefined).map((finding) => finding.level)).toEqual([
      "problem",
      "missing",
      "warn",
    ]);
  });

  it("R-OFU-02 keeps info findings last, with their file and line", () => {
    const report = reportWith(
      [{ id: "row", title: "Row", state: "pass", evidence: [] }],
      [
        { row: "row", level: "info", id: "note", message: "A note.", file: "AGENTS.md", line: 7 },
        { row: "row", level: "warn", id: "w", message: "w" },
      ],
    );
    expect(openFactoryFindingsOf(report, "row", undefined).map((finding) => finding.level)).toEqual(["warn", "info"]);
    expect(openFactoryFindingsOf(report, "row", undefined)[1]?.file).toBe("AGENTS.md");
    expect(openFactoryFindingsOf(report, "row", undefined)[1]?.line).toBe(7);
  });

  it("R-OFU-02 hides the gap findings a team answer covers, keeps the rest", () => {
    const report = reportWith(
      [
        {
          id: "row",
          title: "Row",
          state: "pass",
          evidence: [],
          said: "Weekly task in the owner's account.",
          on: "2026-12-24",
        },
      ],
      [
        { row: "row", level: "ask", id: "a", message: "a" },
        { row: "row", level: "problem", id: "p", message: "p" },
        { row: "row", level: "info", id: "n", message: "n" },
      ],
    );
    expect(openFactoryFindingsOf(report, "row", report.rows[0]?.said).map((f) => f.level)).toEqual(["problem", "info"]);
  });

  it("R-OFU-02 picks what to fix first: failed and ask rows, problem before missing before ask, at most eight", () => {
    const report = reportWith(
      [
        { id: "failed", title: "F", state: "fail", evidence: [] },
        { id: "asked", title: "A", state: "ask", evidence: [] },
        { id: "good", title: "G", state: "pass", evidence: [] },
      ],
      [
        { row: "asked", level: "ask", id: "a2", message: "a2" },
        { row: "good", level: "problem", id: "gp", message: "gp" },
        { row: "failed", level: "warn", id: "fw", message: "fw" },
        { row: "failed", level: "missing", id: "fm", message: "fm" },
        { row: "failed", level: "problem", id: "fp", message: "fp" },
        ...Array.from({ length: 9 }, (_, i) => ({ row: "asked", level: "missing", id: `m${i}`, message: `m${i}` })),
      ],
    );
    const next = openFactoryNext(report);
    expect(next[0]).toMatchObject({ id: "fp" });
    expect(next[1]).toMatchObject({ id: "fm" });
    expect(next[2]).toMatchObject({ id: "m0" });
    expect(next).toHaveLength(8);
    expect(next.every((f) => f.level !== "warn")).toBe(true);
  });

  it("R-OFU-02 keeps the team's own rows, departments and the rows left out of the standard", () => {
    const report = decodeOpenFactoryReport({
      rows: [{ station: "ship", id: "merge", title: "Merge", state: "pass", evidence: [], own: true }],
      findings: [],
      met: 1,
      onWord: 1,
      meets: true,
      tool: "1.30.0",
      facts: { standard: { own: 1, without: ["tools", "upkeep"] } },
      departments: [
        {
          id: "seo",
          title: "SEO",
          rows: [{ station: "find", id: "upkeep", title: "Upkeep", state: "fail", evidence: [] }],
          findings: [{ row: "upkeep", level: "missing", id: "no-schedule", message: "No schedule." }],
          met: 0,
          onWord: 0,
          meets: false,
        },
        { id: "broken", title: "" },
      ],
    });
    expect(report.rows[0]?.own).toBe(true);
    expect(report.standardWithout).toEqual(["tools", "upkeep"]);
    expect(report.departments).toHaveLength(1);
    const seo = report.departments[0];
    expect(seo?.title).toBe("SEO");
    expect(openFactoryNext(seo ?? { rows: [], findings: [] })).toEqual([
      { row: "upkeep", level: "missing", id: "no-schedule", message: "No schedule." },
    ]);
  });

  it("R-OFU-02 keeps an answer that said with its day, and survives a missing report shape", () => {
    const report = reportWith(
      [{ id: "upkeep", title: "Upkeep", state: "ask", evidence: [], said: "Weekly task", on: "2026-12-24" }],
      [],
    );
    expect(report.rows[0]?.said).toBe("Weekly task");
    expect(report.rows[0]?.on).toBe("2026-12-24");
    const empty = decodeOpenFactoryReport({});
    expect(empty.rows).toEqual([]);
    expect(empty.findings).toEqual([]);
    expect(empty.meets).toBe(false);
    expect(empty.tool).toBeUndefined();
  });
});
