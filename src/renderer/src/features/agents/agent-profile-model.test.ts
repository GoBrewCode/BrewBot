import {
  type AgentProviderRef,
  type AgentProviderStatus,
  type AgentStatus,
  type ClientAgentModelOption,
  isAgentProviderRef,
} from "@brewbot/contracts/ipc";
import { describe, expect, it } from "vitest";
import { resolveAgentProfileModel } from "./agent-profile-model";

function providerRef(provider: string): AgentProviderRef {
  if (isAgentProviderRef(provider)) return provider;
  throw new Error(`Unknown test provider ${provider}`);
}

function option(provider: string, id: string, extra: Partial<ClientAgentModelOption> = {}): ClientAgentModelOption {
  return {
    provider: providerRef(provider),
    id,
    name: id,
    description: "",
    defaultReasoningEffort: "medium",
    supportedReasoningEfforts: ["low", "medium", "high"],
    ...extra,
  };
}

function statusWith(rows: Array<Partial<AgentProviderStatus> & { id: AgentProviderStatus["id"] }>): AgentStatus {
  return {
    phase: "ready",
    cliVersion: null,
    auth: { kind: "signed-out" },
    capabilities: { chat: "ready", browser: "ready", computerUse: "ready" },
    message: null,
    fullAccess: true,
    providers: rows.map((row) => ({ state: "available", version: null, message: null, ...row })),
  };
}

const READY = statusWith([{ id: "claude" }, { id: "codex" }, { id: "grok" }]);

const CURRENT = { provider: "claude", model: "claude-sonnet-4-5", reasoningEffort: "medium" } as const;

const OPTIONS = [
  option("claude", "claude-sonnet-4-5"),
  option("claude", "claude-opus-5"),
  option("claude", "claude-opus-5-5"),
  option("claude", "claude-opus-5-6"),
  option("claude", "claude-haiku-4-5"),
  option("claude", "claude-sonnet-4-20250514"),
  option("codex", "gpt-5", { supportedReasoningEfforts: ["low", "medium", "high", "xhigh"] }),
];

function shuffled<T>(items: readonly T[], seed: number): T[] {
  const rotated = [...items.slice(seed), ...items.slice(0, seed)];
  return seed % 2 === 1 ? rotated.reverse() : rotated;
}

describe("resolveAgentProfileModel", () => {
  it("returns nothing to change when the model inherits and no effort is given", () => {
    expect(resolveAgentProfileModel({}, CURRENT, OPTIONS, READY)).toEqual({});
    expect(resolveAgentProfileModel({ model: "inherit" }, CURRENT, OPTIONS, READY)).toEqual({});
  });

  it("reports model-unknown when a provider is given without a model and it differs from the current one", () => {
    expect(resolveAgentProfileModel({ provider: "codex" }, CURRENT, OPTIONS, READY)).toEqual({
      problem: "model-unknown",
    });
  });

  it("applies only the effort when the model inherits", () => {
    expect(resolveAgentProfileModel({ effort: "high" }, CURRENT, OPTIONS, READY)).toEqual({
      choice: { provider: "claude", model: "claude-sonnet-4-5", reasoningEffort: "high" },
    });
  });

  it("keeps the current effort with effort-unsupported when an inherited model cannot take the effort", () => {
    expect(resolveAgentProfileModel({ effort: "ultra" }, CURRENT, OPTIONS, READY)).toEqual({
      problem: "effort-unsupported",
    });
  });

  it("matches an exact id whatever the list order", () => {
    for (const seed of [0, 1, 2, 3]) {
      expect(resolveAgentProfileModel({ model: "gpt-5" }, CURRENT, shuffled(OPTIONS, seed), READY)).toEqual({
        choice: { provider: "codex", model: "gpt-5", reasoningEffort: "medium" },
      });
    }
  });

  it("compares ids and provider names case-insensitively", () => {
    expect(resolveAgentProfileModel({ model: "GPT-5", provider: "CODEX" }, CURRENT, OPTIONS, READY)).toEqual({
      choice: { provider: "codex", model: "gpt-5", reasoningEffort: "medium" },
    });
  });

  it("prefers an exact id over an alias", () => {
    const options = [option("claude", "claude-opus-9"), option("claude", "opus")];
    expect(resolveAgentProfileModel({ model: "opus" }, CURRENT, options, READY)).toEqual({
      choice: { provider: "claude", model: "opus", reasoningEffort: "medium" },
    });
  });

  it("with an exact id in several providers, prefers connected, then the current provider, then list order", () => {
    const options = [option("codex", "shared"), option("claude", "shared"), option("grok", "shared")];
    const onlyConnected = statusWith([
      { id: "codex", state: "sign-in-required" },
      { id: "claude", state: "available" },
      { id: "grok", state: "available" },
    ]);
    expect(resolveAgentProfileModel({ model: "shared" }, CURRENT, options, onlyConnected).choice?.provider).toBe(
      "claude",
    );
    const sameState = statusWith([
      { id: "codex", state: "available" },
      { id: "claude", state: "available" },
    ]);
    expect(resolveAgentProfileModel({ model: "shared" }, CURRENT, options, sameState).choice?.provider).toBe("claude");
    const listOrder = [option("grok", "shared"), option("codex", "shared")];
    expect(resolveAgentProfileModel({ model: "shared" }, CURRENT, listOrder, READY).choice?.provider).toBe("grok");
  });

  it("with a provider given, only that provider's options count", () => {
    const options = [option("claude", "shared"), option("codex", "shared")];
    expect(resolveAgentProfileModel({ model: "shared", provider: "codex" }, CURRENT, options, READY)).toEqual({
      choice: { provider: "codex", model: "shared", reasoningEffort: "medium" },
    });
  });

  it("ignores a kept option unless it is the current model", () => {
    const kept = [
      option("codex", "old-model", { listing: "kept" }),
      option("claude", "claude-sonnet-4-5", { listing: "kept" }),
    ];
    expect(resolveAgentProfileModel({ model: "old-model" }, CURRENT, kept, READY)).toEqual({
      problem: "model-unknown",
    });
    expect(resolveAgentProfileModel({ model: "claude-sonnet-4-5" }, CURRENT, kept, READY)).toEqual({});
  });

  it("resolves the opus alias to the newest version whatever the list order", () => {
    for (const seed of [0, 1, 2, 3, 4]) {
      expect(resolveAgentProfileModel({ model: "opus" }, CURRENT, shuffled(OPTIONS, seed), READY).choice?.model).toBe(
        "claude-opus-5-6",
      );
    }
  });

  it("ranks a plain version below a longer one with the same leading numbers", () => {
    const options = [option("claude", "claude-opus-5"), option("claude", "claude-opus-5-1")];
    expect(resolveAgentProfileModel({ model: "opus" }, CURRENT, options, READY).choice?.model).toBe("claude-opus-5-1");
  });

  it("ignores 8-digit date parts when it compares versions", () => {
    const haikuCurrent = { ...CURRENT, model: "claude-haiku-4-5" };
    expect(resolveAgentProfileModel({ model: "sonnet" }, haikuCurrent, OPTIONS, READY).choice?.model).toBe(
      "claude-sonnet-4-5",
    );
    const dated = [option("claude", "claude-sonnet-4-20250514"), option("claude", "claude-sonnet-4-1")];
    expect(resolveAgentProfileModel({ model: "sonnet" }, CURRENT, dated, READY).choice?.model).toBe(
      "claude-sonnet-4-1",
    );
  });

  it("matches an alias only inside the given provider", () => {
    const options = [option("claude", "claude-haiku-4-5"), option("codex", "gpt-haiku-6")];
    expect(resolveAgentProfileModel({ model: "haiku", provider: "codex" }, CURRENT, options, READY)).toEqual({
      choice: { provider: "codex", model: "gpt-haiku-6", reasoningEffort: "medium" },
    });
  });

  it("reports model-unknown when nothing matches", () => {
    expect(resolveAgentProfileModel({ model: "no-such-model" }, CURRENT, OPTIONS, READY)).toEqual({
      problem: "model-unknown",
    });
  });

  it("reports provider-not-connected when a match exists but its provider is not connected", () => {
    const status = statusWith([{ id: "codex", state: "sign-in-required" }]);
    expect(resolveAgentProfileModel({ model: "gpt-5" }, CURRENT, OPTIONS, status)).toEqual({
      problem: "provider-not-connected",
    });
  });

  it("treats an off row as not connected", () => {
    const status = statusWith([{ id: "codex", state: "available", off: true }]);
    expect(resolveAgentProfileModel({ model: "gpt-5" }, CURRENT, OPTIONS, status)).toEqual({
      problem: "provider-not-connected",
    });
  });

  it("treats a provider without a status row as not connected", () => {
    for (const status of [statusWith([]), null])
      expect(resolveAgentProfileModel({ model: "gpt-5" }, CURRENT, OPTIONS, status)).toEqual({
        problem: "provider-not-connected",
      });
  });

  it("reports provider-not-connected for an alias when its named provider is not connected and nothing matched", () => {
    const options = [option("codex", "gpt-5")];
    const status = statusWith([{ id: "claude", state: "sign-in-required" }]);
    expect(resolveAgentProfileModel({ model: "opus" }, CURRENT, options, status)).toEqual({
      problem: "provider-not-connected",
    });
  });

  it("reports provider-not-connected for a given provider with no match when its row is not connected", () => {
    const status = statusWith([{ id: "codex", state: "not-installed" }]);
    expect(resolveAgentProfileModel({ model: "nothing", provider: "codex" }, CURRENT, OPTIONS, status)).toEqual({
      problem: "provider-not-connected",
    });
  });

  it("keeps the current effort when the target supports it", () => {
    expect(
      resolveAgentProfileModel({ model: "gpt-5" }, { ...CURRENT, reasoningEffort: "high" }, OPTIONS, READY),
    ).toEqual({
      choice: { provider: "codex", model: "gpt-5", reasoningEffort: "high" },
    });
  });

  it("uses the default effort when the current effort is not supported by the target", () => {
    const current = { ...CURRENT, reasoningEffort: "xhigh" as const };
    expect(resolveAgentProfileModel({ model: "claude-haiku-4-5" }, current, OPTIONS, READY)).toEqual({
      choice: { provider: "claude", model: "claude-haiku-4-5", reasoningEffort: "medium" },
    });
  });

  it("uses the profile effort when the target supports it", () => {
    expect(resolveAgentProfileModel({ model: "gpt-5", effort: "xhigh" }, CURRENT, OPTIONS, READY)).toEqual({
      choice: { provider: "codex", model: "gpt-5", reasoningEffort: "xhigh" },
    });
  });

  it("keeps the current effort with effort-unsupported when the profile effort is not supported", () => {
    expect(
      resolveAgentProfileModel(
        { model: "claude-haiku-4-5", effort: "max" },
        { ...CURRENT, reasoningEffort: "high" },
        OPTIONS,
        READY,
      ),
    ).toEqual({
      choice: { provider: "claude", model: "claude-haiku-4-5", reasoningEffort: "high" },
      problem: "effort-unsupported",
    });
  });

  it("uses the default with effort-unsupported when the profile effort is not a known effort", () => {
    expect(resolveAgentProfileModel({ model: "claude-haiku-4-5", effort: "turbo" }, CURRENT, OPTIONS, READY)).toEqual({
      choice: { provider: "claude", model: "claude-haiku-4-5", reasoningEffort: "medium" },
      problem: "effort-unsupported",
    });
  });

  it("omits the choice when it equals the current provider, model and effort", () => {
    expect(resolveAgentProfileModel({ model: "claude-sonnet-4-5", effort: "medium" }, CURRENT, OPTIONS, READY)).toEqual(
      {},
    );
  });

  it("skips an option whose provider is not a known provider", () => {
    const options = [option("not-a-provider", "gpt-5")];
    expect(resolveAgentProfileModel({ model: "gpt-5" }, CURRENT, options, READY)).toEqual({ problem: "model-unknown" });
  });
});
