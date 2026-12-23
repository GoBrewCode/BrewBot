// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  parseAddPluginInput,
  parseAgentPluginInput,
  parseChannelPluginChange,
  parseChannelPluginChannel,
  parseChannelPluginRetry,
  parsePluginIdInput,
} from "./plugin-inputs";

function refusal(parse: () => unknown): string | undefined {
  try {
    parse();
    return undefined;
  } catch (error) {
    return error instanceof Error && "code" in error ? String(error.code) : undefined;
  }
}

describe("R-SW-05 plugin IPC input checks in the main process", () => {
  it("R-SW-05 accepts a well-formed channel plugin change", () => {
    expect(parseChannelPluginChange({ channelId: "group-demo", pluginId: "plugin-a" })).toEqual({
      channelId: "group-demo",
      pluginId: "plugin-a",
    });
  });

  it("R-SW-05 refuses a change without a plugin id with error.channelPlugins.inputInvalid", () => {
    expect(refusal(() => parseChannelPluginChange({ channelId: "group-demo" }))).toBe(
      "error.channelPlugins.inputInvalid",
    );
  });

  it("R-SW-05 refuses a channel input that is not an object", () => {
    expect(refusal(() => parseChannelPluginChannel("group-demo"))).toBe("error.channelPlugins.inputInvalid");
  });

  it("R-SW-05 refuses a retry whose agent id is not text", () => {
    expect(refusal(() => parseChannelPluginRetry({ channelId: "group-demo", agentId: 7 }))).toBe(
      "error.channelPlugins.inputInvalid",
    );
  });

  it("R-SW-05 refuses a plugin id that is too long for an identifier", () => {
    expect(refusal(() => parsePluginIdInput({ pluginId: "x".repeat(10_000) }))).toBe(
      "error.channelPlugins.inputInvalid",
    );
  });

  it("R-SW-05 refuses an add with no skill path chosen", () => {
    expect(refusal(() => parseAddPluginInput({ draftId: "draft-1", skillPaths: [] }))).toBe(
      "error.channelPlugins.inputInvalid",
    );
  });

  it("R-SW-05 accepts an agent id for the list of its plugin skills", () => {
    expect(parseAgentPluginInput({ agentId: "bot-peer" })).toEqual({ agentId: "bot-peer" });
  });
});
