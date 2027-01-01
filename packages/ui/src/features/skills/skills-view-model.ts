import type { InstalledSkill } from "@brewbot/contracts/ipc";
import type { MarketplaceAgent, MarketplaceModel } from "../marketplace/marketplace-model";

export type SkillsModel = Pick<
  MarketplaceModel,
  | "agents"
  | "installedSkill"
  | "installedSkills"
  | "skillRead"
  | "skillBusy"
  | "setSkillEnabled"
  | "changeSkill"
  | "readSkills"
  | "error"
  | "notice"
  | "clearError"
  | "librarySkills"
  | "deleteLibrarySkills"
  | "createSkill"
>;

import { matches } from "../marketplace/marketplace-skill-state";

export interface SkillRow {
  skill: InstalledSkill;
  holders: MarketplaceAgent[];
}

export function botSkills(model: SkillsModel, botId: string): readonly InstalledSkill[] {
  return model.installedSkills?.(botId) ?? [];
}

export function allSkillRows(model: SkillsModel): SkillRow[] {
  const rows = new Map<string, SkillRow>();
  for (const agent of model.agents()) {
    for (const skill of botSkills(model, agent.id)) {
      const row = rows.get(skill.skillId);
      if (row) row.holders.push(agent);
      else rows.set(skill.skillId, { skill, holders: [agent] });
    }
  }
  return [...rows.values()].sort((left, right) => left.skill.name.localeCompare(right.skill.name));
}

export function matchesSkill(skill: InstalledSkill, query: string): boolean {
  return matches(query, `${skill.name} ${skill.description ?? ""}`);
}

export function filterSkills(skills: readonly InstalledSkill[], query: string): InstalledSkill[] {
  return skills.filter((skill) => matchesSkill(skill, query));
}
