import { sourceText } from "@brewbot/i18n/source";
import { describe, expect, it } from "vitest";
import { chatFailureReason } from "./messaging-types";
import { isOtherBrewBotPost } from "./whatsapp/whatsapp-loop-guard";

const stalled = sourceText("status.messaging.stalled");
const turnStalled = (provider: string) => sourceText("error.agent.turnStalled", { provider });
const stepStalled = (detail: string) => sourceText("error.agent.stepStalled", { detail });

describe("chatFailureReason for a stalled turn", () => {
  it("posts the stall reason that names the model", () => {
    expect(chatFailureReason(turnStalled("My Lab"))).toBe(turnStalled("My Lab"));
    expect(chatFailureReason(turnStalled("Claude"))).toBe(turnStalled("Claude"));
  });

  it("posts the fixed stall text when the model name is a path or holds a secret", () => {
    for (const provider of [
      "/Users/ana/models/local",
      "C:\\models\\local",
      "~/models",
      "lab sk-ant-api03-abcdefghijkl",
    ])
      expect(chatFailureReason(turnStalled(provider))).toBe(stalled);
  });

  it("never posts the step of a stalled turn", () => {
    expect(chatFailureReason(stepStalled("Read /Users/ana/OpenBot/Agents/agent-1/AGENTS.md"))).toBe(stalled);
  });

  it("keeps the provider's own text out of the chat", () => {
    expect(chatFailureReason("Claude Code failed: /home/ana/.claude/settings.json is not valid.")).toBeNull();
    expect(chatFailureReason(`${turnStalled("My Lab")} /home/ana`)).toBeNull();
    expect(chatFailureReason(stalled)).toBeNull();
  });
});

describe("isOtherBrewBotPost for a stall post", () => {
  it("finds the stall posts of another BrewBot on the same number", () => {
    expect(isOtherBrewBotPost(turnStalled("My Lab"))).toBe(true);
    expect(isOtherBrewBotPost(stalled)).toBe(true);
  });

  it("keeps a person's own message about a stall as a request", () => {
    expect(isOtherBrewBotPost("My Lab stopped responding again, can you check?")).toBe(false);
  });
});
