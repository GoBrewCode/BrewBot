import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { INPUT_LIMITS } from "@brewbot/contracts/input-limits";
import { userErrorMessage } from "@brewbot/user-errors";
import { describe, expect, it } from "vitest";
import { parseAgentProfileFile, readAgentProfileFile } from "./agent-profile-file";

const CLAUDE_AGENT_FILE = fileURLToPath(
  new URL("../../../../../marketplace/production-catalog/bundles/pstack/agents/comment-sicko.md", import.meta.url),
);

describe("agent profile file", () => {
  it("reads name, description and instructions from a Claude Code agent file", () => {
    const profile = parseAgentProfileFile(readFileSync(CLAUDE_AGENT_FILE, "utf8"), "comment-sicko.md");
    expect(profile.name).toBe("comment-sicko");
    expect(profile.description).toBe("A deranged comment-hater that savors deletion and condemns workaround code.");
    expect(profile.instructions.startsWith("# Comment Sicko")).toBe(true);
    expect(profile.ignored).toEqual([]);
  });

  it("quotes unquoted values that contain a colon followed by a space", () => {
    const source = [
      "---",
      "name: reviewer",
      'description: Use this agent when x. Examples: user: "hi"',
      "---",
      "Review the diff.",
    ].join("\n");
    expect(parseAgentProfileFile(source, "reviewer.md").description).toBe(
      'Use this agent when x. Examples: user: "hi"',
    );
  });

  it("keeps tools, permissionMode, hooks and an unknown key only in ignored", () => {
    const source = [
      "---",
      "name: worker",
      "tools: Read, Grep",
      "permissionMode: plan",
      "hooks:",
      "  PreToolUse: []",
      "color: blue",
      "extra: 1",
      "---",
      "Do the work.",
    ].join("\n");
    const profile = parseAgentProfileFile(source, "worker.md");
    expect(profile.ignored).toEqual(["tools", "permissionMode", "hooks", "color", "extra"]);
    expect(Object.keys(profile).sort()).toEqual(["ignored", "instructions", "name"]);
  });

  it("reads model, provider, effort and title as trimmed text", () => {
    const source = [
      "---",
      "name: planner",
      "title:  Planner  ",
      "model: claude-opus-5-6",
      "provider: claude",
      "effort: 2",
      "description:",
      "---",
      "Plan.",
    ].join("\n");
    expect(parseAgentProfileFile(source, "planner.md")).toEqual({
      name: "planner",
      title: "Planner",
      model: "claude-opus-5-6",
      provider: "claude",
      effort: "2",
      instructions: "Plan.",
      ignored: [],
    });
  });

  it("refuses an array or object for a known field", () => {
    expect(() => parseAgentProfileFile("---\nname: [a, b]\n---\nBody", "x.md")).toThrow(
      `The "name" value in the file must be text.`,
    );
    expect(() => parseAgentProfileFile("---\nmodel:\n  id: x\n---\nBody", "x.md")).toThrow(
      `The "model" value in the file must be text.`,
    );
  });

  it("uses the file name without its extension when name is absent", () => {
    expect(parseAgentProfileFile("Body", "  my agent.markdown ").name).toBe("my agent");
    expect(parseAgentProfileFile("Body", "Notes.MD").name).toBe("Notes");
  });

  it("cuts a file name to the name limit", () => {
    expect(parseAgentProfileFile("Body", `${"a".repeat(200)}.md`).name).toHaveLength(80);
  });

  it("throws when the name is absent and the file name is empty", () => {
    expect(() => parseAgentProfileFile("Body", ".md")).toThrow("The file has no name. Add a name line");
  });

  it("refuses a name, title, description or instructions over its limit", () => {
    expect(() => parseAgentProfileFile(`---\nname: ${"a".repeat(81)}\n---\nBody`, "x.md")).toThrow(
      `The "name" value in the file is longer than 80 characters`,
    );
    expect(() => parseAgentProfileFile(`---\nname: ok\ntitle: ${"t".repeat(121)}\n---\nBody`, "x.md")).toThrow(
      `The "title" value in the file is longer than 120 characters`,
    );
    expect(() => parseAgentProfileFile(`---\nname: ok\ndescription: ${"d".repeat(2001)}\n---\nBody`, "x.md")).toThrow(
      `The "description" value in the file is longer than 2000 characters`,
    );
    expect(() => parseAgentProfileFile(`---\nname: ok\n---\n${"i".repeat(32_001)}`, "x.md")).toThrow(
      `The "instructions" value in the file is longer than 32000 characters`,
    );
  });

  it("accepts a value exactly at its limit", () => {
    expect(parseAgentProfileFile(`---\nname: ${"a".repeat(80)}\n---\nBody`, "x.md").name).toHaveLength(80);
  });

  it("throws when the frontmatter has no closing fence", () => {
    expect(() => parseAgentProfileFile("---\nname: x\nBody", "x.md")).toThrow("no closing --- line");
  });

  it("accepts a fence with trailing spaces and an empty frontmatter", () => {
    expect(parseAgentProfileFile("---  \n---\nBody\n---\nMore", "empty.md")).toEqual({
      name: "empty",
      instructions: "Body\n---\nMore",
      ignored: [],
    });
  });

  it("treats a file without frontmatter as the body", () => {
    expect(parseAgentProfileFile("  Just text  \n", "plain.md")).toEqual({
      name: "plain",
      instructions: "Just text",
      ignored: [],
    });
  });

  it("strips a BOM and normalises CRLF line endings", () => {
    const profile = parseAgentProfileFile("\uFEFF---\r\nname: crlf\r\n---\r\nLine one\r\nLine two\r\n", "x.md");
    expect(profile.name).toBe("crlf");
    expect(profile.instructions).toBe("Line one\nLine two");
  });

  it("throws when the body is empty", () => {
    expect(() => parseAgentProfileFile("---\nname: x\n---\n   \n", "x.md")).toThrow(
      "no instructions. Add them below the frontmatter",
    );
  });

  it("throws when the frontmatter is not a mapping", () => {
    expect(() => parseAgentProfileFile("---\n- a\n- b\n---\nBody", "x.md")).toThrow("not valid YAML");
    expect(() => parseAgentProfileFile("---\njust text\n---\nBody", "x.md")).toThrow("not valid YAML");
  });

  it("throws when the frontmatter is invalid even after quoting", () => {
    expect(() => parseAgentProfileFile("---\nname: x\n  bad: [\n---\nBody", "x.md")).toThrow("not valid YAML");
  });

  it("reads a file from its bytes", async () => {
    const file = new File([new TextEncoder().encode("---\nname: from-file\n---\nDo it.")], "from-file.md");
    expect(await readAgentProfileFile(file)).toEqual({ name: "from-file", instructions: "Do it.", ignored: [] });
  });

  it("refuses a file that is too large before reading it", async () => {
    const file = new File([new Uint8Array(256_001)], "big.md");
    await expect(readAgentProfileFile(file)).rejects.toThrow("The file is too large. Use a file below 250 KB.");
  });

  it("refuses bytes that are not UTF-8", async () => {
    const file = new File([new Uint8Array([0x23, 0xff, 0xfe, 0x20])], "bad.md");
    await expect(readAgentProfileFile(file)).rejects.toThrow("not UTF-8 text. Save it as UTF-8");
  });

  it("refuses text with a NUL character", async () => {
    const file = new File([new TextEncoder().encode("name\0x")], "nul.md");
    await expect(readAgentProfileFile(file)).rejects.toThrow("not UTF-8 text. Save it as UTF-8");
  });

  it("keeps each reason when the screen formats the error", () => {
    const refused = ["---\nname: x\nBody", "---\n- a\n---\nBody", "---\nname: [a]\n---\nBody", "---\nname: x\n---\n"];
    for (const source of [...refused, "x".repeat(INPUT_LIMITS.agentInstructionsFile + 1)]) {
      let failure: unknown;
      try {
        parseAgentProfileFile(source, "x.md");
      } catch (error) {
        failure = error;
      }
      expect(failure).toBeInstanceOf(Error);
      expect(userErrorMessage(failure, "fallback")).toBe(failure instanceof Error ? failure.message : "");
    }
  });
});
