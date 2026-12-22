import {
  decodeMcpLinkResult,
  decodeMcpManagementState,
  parseMcpLinkRequest,
  parseMcpManagementInput,
} from "../brewbot-mcp";
import { adminRoute, type OptionalRouteCodec } from "./admin-wire";

export const BREWBOT_MCP_CAPABILITY = "openbot-mcp-v1";
export const BREWBOT_MCP_ROUTE = "/v1/brewbot-mcp";
export const BREWBOT_MCP_LINK_ROUTE = "/v1/brewbot-mcp/link";
export const BREWBOT_MCP_CODECS: ReadonlyMap<string, OptionalRouteCodec> = new Map([
  [BREWBOT_MCP_ROUTE, adminRoute(parseMcpManagementInput, decodeMcpManagementState)],
  [BREWBOT_MCP_LINK_ROUTE, adminRoute(parseMcpLinkRequest, decodeMcpLinkResult)],
]);
