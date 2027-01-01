import {
  isAgentPluginList,
  isChannelPluginList,
  isPluginPreview,
  isPluginSummary,
  isPluginUpdatePreview,
  type PluginPreview,
} from "@brewbot/contracts/ipc";
import { guardedDecoder, guardedListDecoder } from "@brewbot/contracts/ipc-decoding";

export const decodePluginSummary = guardedDecoder(isPluginSummary, "plugin response");
export const decodePluginSummaryList = guardedListDecoder(isPluginSummary, "plugin list response");
export const decodePluginPreview = guardedDecoder(isPluginPreview, "plugin preview response");
export const decodePluginUpdatePreview = guardedDecoder(isPluginUpdatePreview, "plugin update preview response");
export const decodePluginPreviewOrNull = (value: unknown): PluginPreview | null =>
  value === null ? null : decodePluginPreview(value);
export const decodeChannelPluginList = guardedDecoder(isChannelPluginList, "channel plugin list response");
export const decodeAgentPluginList = guardedDecoder(isAgentPluginList, "agent plugin list response");
export const decodeChannelPluginUsage = guardedListDecoder(
  (value: unknown): value is string => typeof value === "string",
  "channel plugin usage response",
);
export const decodeNothing = (): void => undefined;
