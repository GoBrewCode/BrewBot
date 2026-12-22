import { parseHostedServerName } from "@brewbot/contracts/hosted-servers";

export const FALLBACK_SERVER_NAME = "BrewBot";

export function hostedServerDefaultName(translated: string): string {
  return (
    parseHostedServerName(translated) ??
    parseHostedServerName(`${FALLBACK_SERVER_NAME} ${translated}`) ??
    FALLBACK_SERVER_NAME
  );
}
