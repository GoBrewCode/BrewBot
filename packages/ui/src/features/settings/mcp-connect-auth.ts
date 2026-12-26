import type { McpServerConfig } from "@brewbot/contracts/ipc";
import {
  isMcpFieldLink,
  type McpAuthValues,
  type McpConnectFlow,
  mcpFlowFields,
} from "@brewbot/contracts/mcp-connect-flows";
import type { AppTranslate } from "@brewbot/i18n";

export function mcpFlowError(
  config: McpServerConfig,
  flow: McpConnectFlow | null | undefined,
  values: McpAuthValues,
  t: AppTranslate,
): string | null {
  for (const field of mcpFlowFields(flow)) {
    const value = (values[field.id] ?? "").trim();
    if (field.url && value && !isMcpFieldLink(value, config)) {
      return config.transport === "stdio"
        ? t("mcp.connect.httpsAddressRequired")
        : t("mcp.connect.httpsLinkRequired", { hostname: new URL(config.url).hostname });
    }
  }
  return null;
}
