// @vitest-environment node

import { INPUT_LIMITS } from "@brewbot/contracts/input-limits";
import { describe, expect, it } from "vitest";
import { parseCreateAgent } from "./agent-inputs";

const base = { name: "Helper", description: "Helps", avatarSeed: "avatar-1", avatarHue: null, initialMessage: "Hi" };

describe("create agent payloads from the renderer", () => {
  it("keeps the title and the instructions when they are sent", () => {
    const parsed = parseCreateAgent({ ...base, title: "Analyst", instructions: "Always answer in short lines." });
    expect(parsed.title).toBe("Analyst");
    expect(parsed.instructions).toBe("Always answer in short lines.");
  });

  it("leaves the title and the instructions out when they are absent", () => {
    const parsed = parseCreateAgent(base);
    expect("title" in parsed).toBe(false);
    expect("instructions" in parsed).toBe(false);
  });

  it("accepts a title and instructions at their limits", () => {
    const parsed = parseCreateAgent({
      ...base,
      title: "t".repeat(INPUT_LIMITS.agentTitle),
      instructions: "i".repeat(INPUT_LIMITS.agentInstructionsFile),
    });
    expect(parsed.title).toHaveLength(INPUT_LIMITS.agentTitle);
    expect(parsed.instructions).toHaveLength(INPUT_LIMITS.agentInstructionsFile);
  });

  it("refuses a title over its limit", () => {
    expect(() => parseCreateAgent({ ...base, title: "t".repeat(INPUT_LIMITS.agentTitle + 1) })).toThrow(
      "title is too long.",
    );
  });

  it("refuses instructions over their limit", () => {
    expect(() =>
      parseCreateAgent({ ...base, instructions: "i".repeat(INPUT_LIMITS.agentInstructionsFile + 1) }),
    ).toThrow("instructions is too long.");
  });

  it("refuses a title or instructions that is not a string", () => {
    expect(() => parseCreateAgent({ ...base, title: 3 })).toThrow("Invalid title.");
    expect(() => parseCreateAgent({ ...base, instructions: ["a"] })).toThrow("Invalid instructions.");
  });
});
