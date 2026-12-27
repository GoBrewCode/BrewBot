import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Options } from "@anthropic-ai/claude-agent-sdk";
import { isDynamicRecord } from "@brewbot/contracts/runtime-values";
import { Effect } from "effect";
import { afterEach, beforeEach, expect, it } from "vitest";
import type { CustomProviderConfig } from "../opencode/opencode-config";
import { ClaudeAgentClient, claudeEndpointEnvironment } from "./claude-client";

const endpoint: CustomProviderConfig = {
  id: "router",
  name: "Router",
  baseUrl: "http://127.0.0.1:1/v1/",
  apiKey: "endpoint-key",
  headers: [{ name: "X-Team", value: "one" }],
  harness: "claude",
  models: [{ id: "combo-high", name: "High", reasoningEfforts: ["low", "high"], maxOutput: 9_000 }],
};

let directory: string;
beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), "brewbot-claude-endpoint-"));
});
afterEach(() => rm(directory, { recursive: true, force: true }));

function client(opened: Options[]) {
  const claude = new ClaudeAgentClient(
    { executable: "/nonexistent/claude", version: "2.1.358" },
    ({ options }) => {
      if (options) opened.push(options);
      const closed = Promise.withResolvers<void>();
      return {
        [Symbol.asyncIterator]: () => ({
          next: async () => {
            await closed.promise;
            return { done: true, value: undefined };
          },
        }),
        interrupt: async () => undefined,
        supportedModels: async () => [],
        setModel: () => Promise.reject(new Error("A process cannot move to another address.")),
        setPermissionMode: async () => undefined,
        applyFlagSettings: async () => undefined,
        close: () => closed.resolve(),
      };
    },
    undefined,
    5_000,
    undefined,
    undefined,
    undefined,
    undefined,
    directory,
    () => ({ CLAUDE_CONFIG_DIR: directory }),
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    () => [endpoint],
  );
  claude.start();
  return claude;
}

it("gives the endpoint its own address and key, and no sign-in of the person", () => {
  const [model] = endpoint.models;
  if (!model) throw new Error("No model.");
  expect(claudeEndpointEnvironment({ endpoint, model })).toMatchObject({
    ANTHROPIC_BASE_URL: "http://127.0.0.1:1",
    ANTHROPIC_AUTH_TOKEN: "endpoint-key",
    ANTHROPIC_API_KEY: "",
    ANTHROPIC_CUSTOM_HEADERS: "X-Team: one",
    ANTHROPIC_DEFAULT_HAIKU_MODEL: "combo-high",
    CLAUDE_CODE_MAX_OUTPUT_TOKENS: "9000",
  });
  const plain = claudeEndpointEnvironment({ endpoint: { ...endpoint, apiKey: null }, model: { id: "a", name: "A" } });
  expect(plain.ANTHROPIC_AUTH_TOKEN).toBe("none");
  expect(plain.CLAUDE_CODE_EFFORT_LEVEL).toBe("unset");
});

it("lists the endpoint models and restarts Claude when a thread moves to one", async () => {
  const opened: Options[] = [];
  const claude = client(opened);
  const request = (method: string, params: unknown) =>
    Effect.runPromise(claude.request(method, params, (value) => value, 5_000));
  expect(await request("model/list", {})).toMatchObject({
    data: [{ model: "router/combo-high", displayName: "High", defaultReasoningEffort: "low" }],
  });
  opened.length = 0;

  const started = await request("thread/start", { cwd: directory, model: "claude-opus-5-6" });
  const thread = isDynamicRecord(started) && isDynamicRecord(started.thread) ? started.thread.id : null;
  await request("turn/start", {
    threadId: thread,
    model: "router/combo-high",
    input: [{ type: "text", text: "Hello" }],
  });

  expect(opened).toHaveLength(2);
  const [own, moved] = opened;
  expect(own?.env?.ANTHROPIC_AUTH_TOKEN).toBeUndefined();
  expect(moved).toMatchObject({ model: "combo-high", env: { ANTHROPIC_AUTH_TOKEN: "endpoint-key" } });
  expect(moved?.sessionId).toBe(thread);
  if (typeof moved?.settings !== "string") throw new Error("The key must not be on the command line.");
  expect(JSON.parse(await readFile(moved.settings, "utf8"))).toMatchObject({
    env: { ANTHROPIC_BASE_URL: "http://127.0.0.1:1" },
  });
  await Effect.runPromise(claude.stop());
});
