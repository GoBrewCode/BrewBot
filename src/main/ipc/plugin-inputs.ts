import {
  type AddPluginInput,
  type AgentPluginInput,
  type ChannelPluginChangeInput,
  type ChannelPluginChannelInput,
  type ChannelPluginRetryInput,
  type ChannelPluginUsageInput,
  isAddPluginInput,
  isAgentPluginInput,
  isChannelPluginChangeInput,
  isChannelPluginChannelInput,
  isChannelPluginRetryInput,
  isChannelPluginUsageInput,
  isPluginIdInput,
  type PluginIdInput,
} from "@brewbot/contracts/ipc";
import { sourceText } from "@brewbot/i18n/source";

export function pluginInvalidError(): Error {
  return Object.assign(new Error(sourceText("error.channelPlugins.inputInvalid")), {
    code: "error.channelPlugins.inputInvalid",
  });
}

function checked<T>(value: unknown, isValid: (value: unknown) => value is T): T {
  if (!isValid(value)) throw pluginInvalidError();
  return value;
}

export const parsePluginIdInput = (value: unknown): PluginIdInput => checked(value, isPluginIdInput);
export const parseAddPluginInput = (value: unknown): AddPluginInput => checked(value, isAddPluginInput);
export const parseChannelPluginChannel = (value: unknown): ChannelPluginChannelInput =>
  checked(value, isChannelPluginChannelInput);
export const parseChannelPluginChange = (value: unknown): ChannelPluginChangeInput =>
  checked(value, isChannelPluginChangeInput);
export const parseChannelPluginRetry = (value: unknown): ChannelPluginRetryInput =>
  checked(value, isChannelPluginRetryInput);
export const parseChannelPluginUsage = (value: unknown): ChannelPluginUsageInput =>
  checked(value, isChannelPluginUsageInput);
export const parseAgentPluginInput = (value: unknown): AgentPluginInput => checked(value, isAgentPluginInput);
