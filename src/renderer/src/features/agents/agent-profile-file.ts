import { INPUT_LIMITS } from "@brewbot/contracts/input-limits";
import { AGENT_INSTRUCTIONS_READ_LIMIT } from "@brewbot/contracts/ipc";
import { type DynamicRecord, isDynamicRecord } from "@brewbot/contracts/runtime-values";
import { sourceText } from "@brewbot/i18n/source";
import { parse as parseYaml } from "yaml";

export interface AgentProfileFile {
  name: string;
  title?: string;
  description?: string;
  instructions: string;
  model?: string;
  provider?: string;
  effort?: string;
  ignored: string[];
}

const KNOWN_FIELDS = new Set(["name", "title", "description", "model", "provider", "effort"]);
const FENCE = /^---[ \t]*$/u;
const LOOSE_LINE = /^([A-Za-z_][\w-]*):[ \t]+(.+?)[ \t]*$/u;
const QUOTED_START = /^["'|>[{&*!]/u;

export async function readAgentProfileFile(file: File): Promise<AgentProfileFile> {
  if (file.size > AGENT_INSTRUCTIONS_READ_LIMIT)
    throw new Error(
      sourceText("error.agent.profileFileTooLarge", {
        limit: String(Math.floor(AGENT_INSTRUCTIONS_READ_LIMIT / 1024)),
      }),
    );
  const bytes = await file.arrayBuffer();
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new Error(sourceText("error.agent.profileFileNotUtf8"));
  }
  if (text.includes("\0")) throw new Error(sourceText("error.agent.profileFileNotUtf8"));
  return parseAgentProfileFile(text, file.name);
}

export function parseAgentProfileFile(source: string, fileName: string): AgentProfileFile {
  const lines = source
    .replace(/^\uFEFF/u, "")
    .replace(/\r\n/gu, "\n")
    .split("\n");
  let frontmatter = "";
  let body = lines.join("\n");
  if (FENCE.test(lines[0] ?? "")) {
    const close = lines.findIndex((line, index) => index > 0 && FENCE.test(line));
    if (close < 0) throw new Error(sourceText("error.agent.profileFileFrontmatterUnclosed"));
    frontmatter = lines.slice(1, close).join("\n");
    body = lines.slice(close + 1).join("\n");
  }
  const data = parseFrontmatter(frontmatter);
  const name =
    textField(data, "name") ??
    fileName
      .trim()
      .replace(/\.(?:md|markdown)$/iu, "")
      .trim()
      .slice(0, INPUT_LIMITS.agentName)
      .trim();
  if (!name) throw new Error(sourceText("error.agent.profileFileNameMissing"));
  limited("name", name, INPUT_LIMITS.agentName);
  const instructions = body.trim();
  if (!instructions) throw new Error(sourceText("error.agent.profileFileInstructionsMissing"));
  limited("instructions", instructions, INPUT_LIMITS.agentInstructionsFile);
  const profile: AgentProfileFile = {
    name,
    instructions,
    ignored: Object.keys(data).filter((key) => !KNOWN_FIELDS.has(key)),
  };
  const title = textField(data, "title");
  if (title !== undefined) profile.title = limited("title", title, INPUT_LIMITS.agentTitle);
  const description = textField(data, "description");
  if (description !== undefined)
    profile.description = limited("description", description, INPUT_LIMITS.agentDescription);
  const model = textField(data, "model");
  if (model !== undefined) profile.model = model;
  const provider = textField(data, "provider");
  if (provider !== undefined) profile.provider = provider;
  const effort = textField(data, "effort");
  if (effort !== undefined) profile.effort = effort;
  return profile;
}

function parseFrontmatter(frontmatter: string): DynamicRecord {
  let value: unknown;
  try {
    value = parseYaml(frontmatter);
  } catch {
    try {
      value = parseYaml(quoteLooseLines(frontmatter));
    } catch {
      throw new Error(sourceText("error.agent.profileFileYamlInvalid"));
    }
  }
  if (value === null || value === undefined) return {};
  if (!isDynamicRecord(value)) throw new Error(sourceText("error.agent.profileFileYamlInvalid"));
  return value;
}

function quoteLooseLines(frontmatter: string): string {
  return frontmatter
    .split("\n")
    .map((line) => {
      const [, key, value] = LOOSE_LINE.exec(line) ?? [];
      if (key === undefined || value === undefined || !value.includes(": ") || QUOTED_START.test(value)) return line;
      return `${key}: ${JSON.stringify(value)}`;
    })
    .join("\n");
}

function textField(data: DynamicRecord, field: string): string | undefined {
  const value = data[field];
  if (value === undefined || value === null) return undefined;
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    const text = String(value).trim();
    return text === "" ? undefined : text;
  }
  throw new Error(sourceText("error.agent.profileFileFieldNotText", { field }));
}

function limited(field: string, value: string, limit: number): string {
  if (value.length > limit)
    throw new Error(sourceText("error.agent.profileFileFieldTooLong", { field, limit: String(limit) }));
  return value;
}
