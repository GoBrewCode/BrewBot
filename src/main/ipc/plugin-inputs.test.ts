// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  parseAddPluginInput,
  parseAgentPluginChange,
  parseAgentPluginInput,
  parseChannelPluginChange,
  parseChannelPluginChannel,
  parseChannelPluginRetry,
  parsePluginIdInput,
  parsePluginLinkInput,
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

  it("R-SW-05 accepts a GitHub link and refuses a missing or oversized link", () => {
    expect(parsePluginLinkInput({ link: "https://github.com/acme/demo" })).toEqual({
      link: "https://github.com/acme/demo",
    });
    expect(refusal(() => parsePluginLinkInput({}))).toBe("error.channelPlugins.inputInvalid");
    expect(refusal(() => parsePluginLinkInput({ link: "x".repeat(1_001) }))).toBe("error.channelPlugins.inputInvalid");
  });

  it("R-SW-05 accepts a bot plugin change and refuses one without a bot or plugin id", () => {
    expect(parseAgentPluginChange({ agentId: "bot-lead", pluginId: "plugin-a" })).toEqual({
      agentId: "bot-lead",
      pluginId: "plugin-a",
    });
    expect(refusal(() => parseAgentPluginChange({ pluginId: "plugin-a" }))).toBe("error.channelPlugins.inputInvalid");
    expect(refusal(() => parseAgentPluginChange({ agentId: "bot-lead" }))).toBe("error.channelPlugins.inputInvalid");
    expect(refusal(() => parseAgentPluginInput({ agentId: "" }))).toBe("error.channelPlugins.inputInvalid");
  });
});
