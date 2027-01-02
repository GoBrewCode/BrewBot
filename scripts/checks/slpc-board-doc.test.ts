import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const docPath = fileURLToPath(new URL("../../docs/architecture/agents.md", import.meta.url));
const docDir = dirname(docPath);
const LINK = /\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;

const TYPES = ["Epic", "Feature", "User Story", "Technical Story", "Task", "Bug", "Testcase"];
const STATES = ["New", "Accepted", "Active", "Resolved", "Closed", "Blocked", "Removed"];
const TOOLS = [
  "slpc_list",
  "slpc_show",
  "slpc_create",
  "slpc_update",
  "slpc_transition",
  "slpc_assign",
  "slpc_intervention",
  "slpc_intake",
];

/** The text of the `## SLPC board` section: from its heading to the next `## ` heading. */
function slpcSection(text: string): string {
  const lines = text.split("\n");
  const start = lines.indexOf("## SLPC board");
  expect(start).toBeGreaterThanOrEqual(0);
  const next = lines.findIndex((line, index) => index > start && line.startsWith("## "));
  return lines.slice(start, next === -1 ? undefined : next).join("\n");
}

describe("SLPC board documentation", () => {
  it("R-SB-15 documents the SLPC board in docs/architecture/agents.md", () => {
    const section = slpcSection(readFileSync(docPath, "utf8"));

    for (const type of TYPES) expect(section).toContain(`\`${type}\``);
    for (const state of STATES) expect(section).toContain(`\`${state}\``);
    expect(section).toContain("brewbot-slpc-board-v1.json");
    expect(section).toContain("error.slpc.off");
    expect(section).toContain("error.slpc.transition");
    expect(section).toContain("slpc-board-changed");
    for (const tool of TOOLS) expect(section).toContain(`\`${tool}\``);
  });

  it("R-SB-05 the SLPC board section has no leftover grouping concept", () => {
    // The pattern is split so that this test file does not match itself.
    expect(slpcSection(readFileSync(docPath, "utf8"))).not.toMatch(/r[o]om/i);
  });

  it("R-SB-15 links in the SLPC board section point to files that exist", () => {
    const section = slpcSection(readFileSync(docPath, "utf8"));
    const targets = [...section.matchAll(LINK)].map((match) => match[1] ?? "");
    const relative = targets.filter((target) => !/^(https?:|mailto:|#)/.test(target));

    expect(relative.length).toBeGreaterThan(0);
    for (const target of relative) {
      const file = target.split("#")[0] ?? "";
      expect(existsSync(resolve(docDir, file)), target).toBe(true);
    }
  });
});
