import {
  decodeOpenFactoryReport,
  type OpenFactoryReport,
  openFactoryFindingsOf,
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
    expect(openFactoryFindingsOf(report, "row").map((finding) => finding.level)).toEqual([
      "problem",
      "missing",
      "warn",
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
