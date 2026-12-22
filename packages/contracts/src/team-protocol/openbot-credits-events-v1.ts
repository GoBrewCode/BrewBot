import { isDynamicRecord } from "../runtime-values";

export const BREWBOT_CREDITS_EVENTS_CAPABILITY = "openbot-credits-events-v1";

export type BrewBotCreditsEvent = { type: "openbot-credits-changed" };

export function brewBotCreditsEvent(value: unknown): BrewBotCreditsEvent | null {
  if (!isDynamicRecord(value) || value.type !== "openbot-credits-changed") return null;
  return { type: "openbot-credits-changed" };
}
