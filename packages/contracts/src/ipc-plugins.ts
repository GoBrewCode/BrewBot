import { INPUT_LIMITS } from "./input-limits";
import { isBoundedString, isIdentifier, isNullableBoundedString } from "./ipc-bounded-values";
import { isBoolean, isDynamicRecord, isNumber, isOneOf, isString } from "./runtime-values";

export const BUILT_IN_SLPC_PLUGIN_ID = "slpc";

const PLUGIN_SKILL_ID_PREFIX = "plugin:";
const PLUGIN_PATH_LIMIT = 1_000;
const PLUGIN_SKILL_LIMIT = 500;
const PLUGIN_LINK_LIMIT = 1_000;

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
  githubUrl: string | null;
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

export interface PluginLinkInput {
  link: string;
}

export interface AgentPluginChangeInput {
  agentId: string;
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

export function isPluginLinkInput(value: unknown): value is PluginLinkInput {
  return isDynamicRecord(value) && isBoundedString(value.link, PLUGIN_LINK_LIMIT);
}

export function isAgentPluginChangeInput(value: unknown): value is AgentPluginChangeInput {
  return isDynamicRecord(value) && isIdentifier(value.agentId) && isIdentifier(value.pluginId);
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
    isNullableBoundedString(value.githubUrl, PLUGIN_PATH_LIMIT) &&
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

export interface ChannelPluginAgentStatus {
  agentId: string;
  pluginId: string;
  state: "installed" | "failed";
  error: string | null;
}

export interface ChannelPluginView {
  pluginId: string;
  name: string;
  version: string;
  revision: number;
  installedAt: string;
  agents: ChannelPluginAgentStatus[];
}

export interface ChannelPluginList {
  plugins: ChannelPluginView[];
}

export interface ChannelPluginChannelInput {
  channelId: string;
}

export interface ChannelPluginChangeInput {
  channelId: string;
  pluginId: string;
}

export interface ChannelPluginRetryInput {
  channelId: string;
  pluginId?: string;
  agentId?: string;
}

export interface ChannelPluginUsageInput {
  pluginId: string;
}

export interface AgentPluginInput {
  agentId: string;
}

export interface AgentPluginSkill {
  skillId: string;
  pluginId: string;
  slug: string;
  version: number;
  state: "installed" | "modified" | "needs-repair";
  channels: { id: string; name: string }[];
  own: boolean;
  error: string | null;
}

export interface AgentPluginList {
  skills: AgentPluginSkill[];
}

export function isChannelPluginChannelInput(value: unknown): value is ChannelPluginChannelInput {
  return isDynamicRecord(value) && isIdentifier(value.channelId);
}

export function isChannelPluginChangeInput(value: unknown): value is ChannelPluginChangeInput {
  return isDynamicRecord(value) && isIdentifier(value.channelId) && isIdentifier(value.pluginId);
}

export function isChannelPluginRetryInput(value: unknown): value is ChannelPluginRetryInput {
  return (
    isDynamicRecord(value) &&
    isIdentifier(value.channelId) &&
    (value.pluginId === undefined || isIdentifier(value.pluginId)) &&
    (value.agentId === undefined || isIdentifier(value.agentId))
  );
}

export function isChannelPluginUsageInput(value: unknown): value is ChannelPluginUsageInput {
  return isDynamicRecord(value) && isIdentifier(value.pluginId);
}

export function isAgentPluginInput(value: unknown): value is AgentPluginInput {
  return isDynamicRecord(value) && isIdentifier(value.agentId);
}

export function isChannelPluginList(value: unknown): value is ChannelPluginList {
  return isDynamicRecord(value) && Array.isArray(value.plugins) && value.plugins.every(isChannelPluginView);
}

export function isAgentPluginList(value: unknown): value is AgentPluginList {
  return isDynamicRecord(value) && Array.isArray(value.skills) && value.skills.every(isAgentPluginSkill);
}

function isChannelPluginView(value: unknown): value is ChannelPluginView {
  return (
    isDynamicRecord(value) &&
    isIdentifier(value.pluginId) &&
    isString(value.name) &&
    isString(value.version) &&
    isNumber(value.revision) &&
    isString(value.installedAt) &&
    Array.isArray(value.agents) &&
    value.agents.every(isChannelPluginAgentStatus)
  );
}

function isChannelPluginAgentStatus(value: unknown): value is ChannelPluginAgentStatus {
  return (
    isDynamicRecord(value) &&
    isIdentifier(value.agentId) &&
    isIdentifier(value.pluginId) &&
    isOneOf(["installed", "failed"] as const, value.state) &&
    isNullableBoundedString(value.error, 1_000)
  );
}

function isAgentPluginSkill(value: unknown): value is AgentPluginSkill {
  return (
    isDynamicRecord(value) &&
    isBoundedString(value.skillId, PLUGIN_PATH_LIMIT) &&
    isIdentifier(value.pluginId) &&
    isString(value.slug) &&
    isNumber(value.version) &&
    isOneOf(["installed", "modified", "needs-repair"] as const, value.state) &&
    Array.isArray(value.channels) &&
    value.channels.every((channel) => isDynamicRecord(channel) && isIdentifier(channel.id) && isString(channel.name)) &&
    isBoolean(value.own) &&
    isNullableBoundedString(value.error, 1_000)
  );
}
