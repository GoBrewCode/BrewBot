const PREFIX = "project:";

export function projectTaskSenderId(itemId: string): string {
  return `${PREFIX}${itemId}`;
}

export function isProjectTaskSender(id: string): boolean {
  return id.startsWith(PREFIX);
}

export interface ProjectTurnEnd {
  agentId: string;
  taskId: string;
  turnId: string;
  outcome: string;
}

const PROJECT_THREAD_ALLOWED_NAMES: ReadonlySet<string> = new Set([
  "history_search",
  "history_read",
  "web_search",
  "read_image",
  "read_video",
  "tool_search",
  "tool_describe",
  "tool_call",
  "read_agent",
  "read_local_skill",
  "wait_for_command",
  "ask_user",
  "list_agents",
  "list_local_skills",
  "list_tables",
]);

export function projectThreadAllowsTool(name: string): boolean {
  return PROJECT_THREAD_ALLOWED_NAMES.has(name);
}

export function projectThreadMayCall(
  call: { namespace: string | null; tool: string },
  builtinNamespaces: readonly string[],
  computerUseServerId: string,
): boolean {
  if (call.namespace === null) return false;
  if (call.namespace === "openbot") return projectThreadAllowsTool(call.tool);
  return !builtinNamespaces.includes(call.namespace) && call.namespace !== computerUseServerId;
}
