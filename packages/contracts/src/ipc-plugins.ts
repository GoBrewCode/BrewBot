import { INPUT_LIMITS } from "./input-limits";
import { isBoundedString, isIdentifier, isNullableBoundedString } from "./ipc-bounded-values";
import { isBoolean, isDynamicRecord, isNumber, isString } from "./runtime-values";

export const BUILT_IN_SLPC_PLUGIN_ID = "slpc";

const PLUGIN_SKILL_ID_PREFIX = "plugin:";
const PLUGIN_PATH_LIMIT = 1_000;
const PLUGIN_SKILL_LIMIT = 500;

export interface PluginSkillSummary {
  slug: string;
  name: string;
  description: string;
}

export interface PluginSummary {
  id: string;
  name: string;
  version: string;
  description: string;
  revision: number;
  builtIn: boolean;
  sourcePath: string | null;
  skills: PluginSkillSummary[];
  updatedAt: string;
}

export interface PluginPreviewSkill {
  path: string;
  slug: string;
  name: string;
  description: string;
  problem: string | null;
}

export interface PluginPreview {
  draftId: string;
  name: string;
  version: string;
  description: string;
  sourcePath: string;
  skills: PluginPreviewSkill[];
}

export interface AddPluginInput {
  draftId: string;
  skillPaths: string[];
}

export interface PluginIdInput {
  pluginId: string;
}

export function pluginSkillId(pluginId: string, slug: string): string {
  return `${PLUGIN_SKILL_ID_PREFIX}${pluginId}:${slug}`;
}

export function parsePluginSkillId(skillId: string): { pluginId: string; slug: string } | null {
  if (!skillId.startsWith(PLUGIN_SKILL_ID_PREFIX)) return null;
  const rest = skillId.slice(PLUGIN_SKILL_ID_PREFIX.length);
  const separator = rest.indexOf(":");
  if (separator <= 0 || separator === rest.length - 1) return null;
  return { pluginId: rest.slice(0, separator), slug: rest.slice(separator + 1) };
}

export function isPluginSkillId(skillId: string): boolean {
  return parsePluginSkillId(skillId) !== null;
}

export function isAddPluginInput(value: unknown): value is AddPluginInput {
  return (
    isDynamicRecord(value) &&
    isIdentifier(value.draftId) &&
    Array.isArray(value.skillPaths) &&
    value.skillPaths.length > 0 &&
    value.skillPaths.length <= PLUGIN_SKILL_LIMIT &&
    value.skillPaths.every((path) => isBoundedString(path, PLUGIN_PATH_LIMIT))
  );
}

export function isPluginIdInput(value: unknown): value is PluginIdInput {
  return isDynamicRecord(value) && isIdentifier(value.pluginId);
}

export function isPluginSummary(value: unknown): value is PluginSummary {
  return (
    isDynamicRecord(value) &&
    isIdentifier(value.id) &&
    isBoundedString(value.name, INPUT_LIMITS.identifier) &&
    isBoundedString(value.version, INPUT_LIMITS.identifier) &&
    isBoundedString(value.description, PLUGIN_PATH_LIMIT) &&
    isNumber(value.revision) &&
    isBoolean(value.builtIn) &&
    isNullableBoundedString(value.sourcePath, PLUGIN_PATH_LIMIT) &&
    Array.isArray(value.skills) &&
    value.skills.every(isPluginSkillSummary) &&
    isString(value.updatedAt)
  );
}

export function isPluginPreview(value: unknown): value is PluginPreview {
  return (
    isDynamicRecord(value) &&
    isIdentifier(value.draftId) &&
    isString(value.name) &&
    isString(value.version) &&
    isString(value.description) &&
    isBoundedString(value.sourcePath, PLUGIN_PATH_LIMIT) &&
    Array.isArray(value.skills) &&
    value.skills.every(isPluginPreviewSkill)
  );
}

function isPluginSkillSummary(value: unknown): value is PluginSkillSummary {
  return isDynamicRecord(value) && isString(value.slug) && isString(value.name) && isString(value.description);
}

function isPluginPreviewSkill(value: unknown): value is PluginPreviewSkill {
  return (
    isDynamicRecord(value) &&
    isBoundedString(value.path, PLUGIN_PATH_LIMIT) &&
    isString(value.slug) &&
    isString(value.name) &&
    isString(value.description) &&
    isNullableBoundedString(value.problem, 1_000)
  );
}
