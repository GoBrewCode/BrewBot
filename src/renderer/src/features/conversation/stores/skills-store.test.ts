import type { InstalledSkill } from "@brewbot/contracts/ipc";
import { expect, it } from "vitest";
import { channelSkills } from "./skills-store";

const skill = (skillId: string): InstalledSkill => ({
  skillId,
  slug: skillId,
  name: skillId,
  installedVersion: 1,
  availableVersion: 1,
  state: "installed",
});

it("a channel lists only the skills of the plugins that were added to it", () => {
  const skills = ["workspace:find", "home:orca", "plugin:slpc:slpc-lead", "plugin:other:draft"].map(skill);
  const ids = (pluginIds: ReadonlySet<string> | null) => channelSkills(skills, pluginIds).map((entry) => entry.skillId);
  expect(ids(new Set(["slpc"]))).toEqual(["plugin:slpc:slpc-lead"]);
  expect(ids(new Set())).toEqual([]);
  expect(ids(null)).toEqual(["plugin:slpc:slpc-lead", "plugin:other:draft"]);
});
