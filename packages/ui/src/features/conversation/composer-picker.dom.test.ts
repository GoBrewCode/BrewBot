import { describe, expect, it } from "vitest";
import type { ComposerSkill } from "../../data";
import { mentionContextAt, skillMatchRank } from "./composer-picker";

const skill: ComposerSkill = {
  skillId: "skill-release-notes",
  slug: "release-notes",
  name: "Release Notes",
  state: "installed",
  origin: "local",
  description: "Writes a compact summary.",
};

describe("mentionContextAt", () => {
  it.each([
    ["/", "/", ""],
    ["Please /release no", "/", "release no"],
    ["@Chief /rel", "/", "rel"],
    ["@rel", "@", "rel"],
    ["$rel", "$", "rel"],
  ])("opens the picker for %s", (text, trigger, query) => {
    expect(mentionContextAt(text)).toEqual({
      trigger,
      query,
      start: text.length - query.length - 1,
      end: text.length,
    });
  });

  it.each(["/Users/me", "src/main", "and / or", "https://example.com"])("stays closed for %s", (text) => {
    expect(mentionContextAt(text)).toBeNull();
  });
});

it("does not match a provider command with a skill description", () => {
  expect(skillMatchRank(skill, "compact", "/")).toBeNull();
  expect(skillMatchRank(skill, "compact", "$")).toBe(4);
  expect(skillMatchRank(skill, "rel", "/")).toBe(1);
});
