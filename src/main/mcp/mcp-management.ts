import type { McpManagementInput } from "@brewbot/contracts/brewbot-mcp";
import { isFixedSourceText, sourceText } from "@brewbot/i18n/source";
import { Effect, Result } from "effect";
import { McpOperationError } from "../../backend/mcp/mcp-effects";
import type { TeamApiBrewBotMcp } from "../team-api/dependencies";

export async function manageBrewBotMcp(server: TeamApiBrewBotMcp, input: McpManagementInput) {
  const result = await Effect.runPromise(Effect.result(server.manage(input)));
  if (Result.isSuccess(result)) return result.success;
  const error = result.failure instanceof McpOperationError ? result.failure.cause : result.failure;
  throw new Error(
    error instanceof Error && isFixedSourceText(error.message)
      ? error.message
      : sourceText("error.mcp.managementFailed"),
  );
}
