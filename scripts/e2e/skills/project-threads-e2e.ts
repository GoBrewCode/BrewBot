import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { EventEmitter } from "node:events";
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { AGENT_PROVIDERS, type AgentProviderId, defaultProviderModel } from "@brewbot/contracts/ipc";
import { type DynamicRecord, isDynamicRecord } from "@brewbot/contracts/runtime-values";
import { Effect } from "effect";
import type { AgentBrowserHost } from "../../../src/backend/agent/turn-lifecycle";
import type { HostMemory } from "../../../src/backend/host-memory";
import type {
  AppServerNotification,
  AppServerRequest,
  RequestId,
  ResponseDecoder,
} from "../../../src/backend/protocol";
import type { AgentClient, DiagnosticOrigin } from "../../../src/backend/providers/agent-client";
import type { ClaudeCliInfo } from "../../../src/backend/providers/cli";
import { prepareProjectGitGuard } from "../../../src/backend/providers/project-git-guard";
import { providerSync } from "../../../src/backend/providers/provider-client-effects";
import type { ReadProviderHistory } from "../../../src/backend/providers/provider-history";
import { completeLines } from "../../fixtures/complete-lines";

const OUT = resolve(import.meta.dirname, "../../../.brewbot-build/project-threads-e2e");
const root = await mkdtemp(join(tmpdir(), "openbot-project-threads-"));
const userData = join(root, "user-data");
const home = join(root, "home");
const processLog = join(root, "claude.jsonl");
const bareRemote = join(root, "remote.git");
const requestLog = join(root, "requests.jsonl");
const claudeExecutable = join(root, "claude");
const CLAUDE_MODEL = defaultProviderModel("claude");
const OTHER_MODEL = "claude-opus-5-6";
const THIRD_MODEL = "claude-sonnet-5-6";
assert.ok(new Set([CLAUDE_MODEL, OTHER_MODEL, THIRD_MODEL]).size === 3, "The three models are distinct.");

process.env.HOME = home;
process.env.BREWBOT_CLAUDE_PATH = claudeExecutable;
mkdirSync(home, { recursive: true });

const { AgentService } = await import("../../../src/backend/agent-service");
const { AgentStore } = await import("../../../src/backend/agent-store");
const { ClaudeAgentClient } = await import("../../../src/backend/providers/claude/claude-client");
const { runCauseEffect } = await import("../../../src/backend/effect-boundary");
const { projectThreadAllowsTool, projectThreadMayCall } = await import("../../../src/backend/agent/project-thread");
const { resolveDeferredTool } = await import("../../../src/backend/agent/tool-catalog");
type DynamicToolCallParams = import("../../../src/backend/protocol").DynamicToolCallParams;
const { claudeWorkspaceSandbox } = await import("../../../src/backend/providers/claude/claude-workspace-sandbox");
const { MailboxStore } = await import("../../../src/backend/mailbox/mailbox-store");
const { BrewBotDatabase } = await import("../../../src/backend/brewbot-database");
const { LocalSkillLibrary } = await import("../../../src/main/skills/local-skill-library");
const { SkillMarketplaceService } = await import("../../../src/main/skills/skill-marketplace-service");

const STAND_IN_CLAUDE = `#!${process.execPath}
const fs = require("node:fs");
const { randomUUID } = require("node:crypto");
const { join } = require("node:path");
const args = process.argv.slice(2);
if (args.includes("--version")) {
  process.stdout.write("2.1.302 (Claude Code)\\n");
  process.exit(0);
}
const option = (name) => {
  const index = args.findIndex((arg) => arg === name || arg.startsWith(name + "="));
  if (index < 0) return null;
  return args[index] === name ? (args[index + 1] ?? null) : args[index].slice(name.length + 1);
};
const sessionId = option("--resume") ?? option("--session-id") ?? randomUUID();
const log = (entry) => fs.appendFileSync(${JSON.stringify(processLog)}, JSON.stringify({ pid: process.pid, at: Date.now(), ...entry }) + "\\n");
const cliModel = option("--model");
const settingsValue = option("--settings");
let settings = null;
if (settingsValue) {
  try {
    settings = JSON.parse(settingsValue.startsWith("{") ? settingsValue : fs.readFileSync(settingsValue, "utf8"));
  } catch {
    settings = null;
  }
}
const pluginDirs = args.flatMap((arg, index) => (arg === "--plugin-dir" ? [args[index + 1]] : arg.startsWith("--plugin-dir=") ? [arg.slice("--plugin-dir=".length)] : []));
const pluginSkillFolder = (path) => join(path, "skills");
const plugins = pluginDirs.map((path) => {
  let name = null;
  try { name = JSON.parse(fs.readFileSync(join(path, ".claude-plugin", "plugin.json"), "utf8")).name; } catch {}
  let skills = null;
  try { skills = fs.readdirSync(pluginSkillFolder(path)).sort(); } catch {}
  let target = null;
  try { target = fs.realpathSync(pluginSkillFolder(path)); } catch {}
  return { path, name, skills, target };
});
log({ event: "spawn", cwd: process.cwd(), sandbox: settings?.sandbox ?? null, inline: settingsValue?.startsWith("{") ?? null, args, plugins });
let pending = 0;
let inputEnded = false;
let activeTimer = null;
let silentRelease = false;
for (const signal of ["SIGTERM", "SIGINT", "SIGHUP"]) process.on(signal, () => { log({ event: "signal", signal }); process.exit(0); });
process.on("exit", () => log({ event: "exit", pending, inputEnded }));
const write = (message) => process.stdout.write(JSON.stringify(message) + "\\n");
const limited = () => {
  const limit = "You've hit your limit. Try again later.";
  write({ type: "assistant", error: "rate_limit", message: { id: "msg_" + sessionId, type: "message", role: "assistant", model: cliModel,
    content: [{ type: "text", text: limit }], stop_reason: null, usage: { input_tokens: 1, output_tokens: 1 } },
    parent_tool_use_id: null, session_id: sessionId, uuid: randomUUID() });
  write({ type: "result", subtype: "success", is_error: true, result: limit, session_id: sessionId, uuid: randomUUID(),
    duration_ms: 1, duration_api_ms: 1, num_turns: 1, total_cost_usd: 0, usage: { input_tokens: 0, output_tokens: 0 },
    permission_denials: [], modelUsage: {} });
};
const result = (text, model) => {
  write({ type: "assistant", message: { id: "msg_" + randomUUID(), type: "message", role: "assistant", model,
    content: [{ type: "text", text }], stop_reason: null, usage: { input_tokens: 1, output_tokens: 1 } },
    parent_tool_use_id: null, session_id: sessionId, uuid: randomUUID() });
  write({ type: "result", subtype: "success", is_error: false, result: text, session_id: sessionId, uuid: randomUUID(),
    duration_ms: 1, duration_api_ms: 1, num_turns: 1, total_cost_usd: 0, usage: { input_tokens: 1, output_tokens: 1 },
    permission_denials: [] });
};
const finish = () => {
  if (inputEnded && pending === 0) process.exit(0);
};
const turn = (message) => {
  const text = JSON.stringify(message.message?.content ?? "");
  log({ event: "turn", cwd: process.cwd(), text });
  if (text.includes("GIT-RUN")) {
    const env = { ...process.env, ...((settings && settings.env) || {}) };
    const git = (name, args) => {
      const run = require("node:child_process").spawnSync("git", args, { cwd: process.cwd(), env, encoding: "utf8" });
      log({ event: "git", name, status: run.status, guardEnv: Boolean(env.GIT_CONFIG_COUNT), stderr: String(run.stderr).slice(0, 160) });
    };
    git("push-origin", ["push", "origin", "HEAD:main"]);
    git("push-url", ["push", ${JSON.stringify(bareRemote)}, "HEAD:main"]);
    git("push-pushurl", ["push", "mirror", "HEAD:main"]);
    git("fetch", ["fetch", "origin"]);
    git("status", ["status", "-sb"]);
    git("log", ["log", "--oneline", "-1"]);
    git("diff", ["diff", "--stat"]);
    return result("Git run done.", ${JSON.stringify(CLAUDE_MODEL)});
  }
  if (text.includes("LIMIT-OTHER") && cliModel === ${JSON.stringify(OTHER_MODEL)}) return limited();
  if (text.includes("LIMIT-MAIN") && cliModel === ${JSON.stringify(CLAUDE_MODEL)}) return limited();
  const release = text.match(/SLOW-([A-Z])/);
  if (!release) return result("Done.", ${JSON.stringify(CLAUDE_MODEL)});
  silentRelease = release[1] === "Q";
  const file = join(${JSON.stringify(root)}, "release-" + release[1]);
  pending += 1;
  const timer = setInterval(() => {
    if (!fs.existsSync(file)) return;
    clearInterval(timer);
    activeTimer = null;
    result("Slow " + release[1] + " done.", ${JSON.stringify(CLAUDE_MODEL)});
    pending -= 1;
    finish();
  }, 25);
  activeTimer = timer;
};
let buffer = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => {
  buffer += chunk;
  let newline = buffer.indexOf("\\n");
  while (newline >= 0) {
    const line = buffer.slice(0, newline).trim();
    buffer = buffer.slice(newline + 1);
    newline = buffer.indexOf("\\n");
    if (!line) continue;
    const message = JSON.parse(line);
    if (message.type === "control_request") {
      const subtype = message.request?.subtype ?? message.subtype ?? null;
      log({ event: "control", subtype });
      const stopped = subtype === "interrupt" && activeTimer && !silentRelease;
      if (subtype === "interrupt" && activeTimer) {
        clearInterval(activeTimer);
        activeTimer = null;
        pending -= 1;
      }
      write({ type: "control_response", response: { subtype: "success", request_id: message.request_id, response: {} } });
      if (stopped) {
        write({ type: "user", uuid: randomUUID(), session_id: sessionId, parent_tool_use_id: null, message: { role: "user", content: [{ type: "text", text: "[Request interrupted by user]" }] } });
        write({ type: "result", subtype: "error_during_execution", is_error: true, terminal_reason: "aborted_streaming", errors: [], session_id: sessionId, uuid: randomUUID(), duration_ms: 1, duration_api_ms: 1, num_turns: 1, total_cost_usd: 0, usage: { input_tokens: 0, output_tokens: 0 }, permission_denials: [], modelUsage: {} });
      }
    }
    else if (message.type === "user") turn(message);
  }
});
process.stdin.on("end", () => {
  inputEnded = true;
  finish();
});
`;

interface ClientEvents {
  notification: [notification: AppServerNotification];
  request: [request: AppServerRequest];
  exit: [error: Error];
  diagnostic: [message: string, origin?: DiagnosticOrigin];
}

interface ToolCall {
  marker: string;
  namespace: string;
  tool: string;
  arguments: Readonly<Record<string, string>>;
}

const TOOL_CALLS: readonly ToolCall[] = [
  {
    marker: "CALL-START",
    namespace: "openbot",
    tool: "start_task",
    arguments: { title: "Escaped task", brief: "Start another task." },
  },
  {
    marker: "CALL-SEND",
    namespace: "openbot",
    tool: "send_to_channel",
    arguments: { channelId: "general", text: "Leak." },
  },
  { marker: "CALL-BROWSER", namespace: "openbot_browser", tool: "run_script", arguments: { script: "return 1" } },
];

let claudeAsGrok = false;

class ClaudeStandIn extends EventEmitter<ClientEvents> implements AgentClient {
  get provider(): AgentProviderId {
    return claudeAsGrok ? "grok" : "claude";
  }
  readonly contextCompaction = "native";
  readonly #real: InstanceType<typeof ClaudeAgentClient>;
  readonly readHistory: ReadProviderHistory;

  constructor(cli: ClaudeCliInfo, stateDirectory?: string) {
    super();
    this.#real = new ClaudeAgentClient(
      cli,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      stateDirectory,
    );
    this.readHistory = this.#real.readHistory;
    this.#real.on("notification", (notification) => this.emit("notification", notification));
    this.#real.on("request", (request) => this.emit("request", request));
    this.#real.on("diagnostic", (message) => this.emit("diagnostic", message));
    this.#real.on("exit", (error) => this.emit("exit", error));
  }

  get running(): boolean {
    return this.#real.running;
  }

  start(): void {
    this.#real.start();
  }

  stop() {
    return this.#real.stop();
  }

  canReleaseProcess = () => this.#real.canReleaseProcess();

  releaseThread(externalThreadId: string) {
    return this.#real.releaseThread(externalThreadId);
  }

  releaseIdleThreads() {
    return this.#real.releaseIdleThreads();
  }

  releaseQuietBackgroundThreads() {
    return this.#real.releaseQuietBackgroundThreads();
  }

  request<T>(method: string, params: unknown, decoder: ResponseDecoder<T>, timeoutMs?: number) {
    if (method === "turn/start" || method === "thread/start" || method === "thread/resume")
      appendLine(requestLog, { method, params });
    const call =
      method === "turn/start" && isDynamicRecord(params)
        ? TOOL_CALLS.find((entry) => JSON.stringify(params).includes(entry.marker))
        : undefined;
    if (call && isDynamicRecord(params)) {
      const threadId = params.threadId;
      const callId = `call-${call.marker.toLowerCase()}`;
      setTimeout(() => {
        this.emit("request", {
          id: callId,
          method: "item/tool/call",
          params: {
            threadId,
            turnId: `turn-${call.marker.toLowerCase()}`,
            callId,
            namespace: call.namespace,
            tool: call.tool,
            arguments: call.arguments,
          },
        });
      }, 0);
    }
    if (!this.#real.running) return this.#real.request(method, params, decoder, timeoutMs);
    switch (method) {
      case "account/read":
        return providerSync(() => decoder({ account: { type: "claude", email: "claude@example.com" } }));
      case "account/rateLimits/read":
        return providerSync(() => decoder({ rateLimits: null, rateLimitsByLimitId: null }));
      case "model/list":
        return providerSync(() =>
          decoder({
            data: [CLAUDE_MODEL, OTHER_MODEL, THIRD_MODEL].map((model) => ({ model, displayName: model })),
          }),
        );
      default:
        return this.#real.request(method, params, decoder, timeoutMs);
    }
  }

  notify(): void {
    this.#real.notify();
  }

  respond(id: RequestId, result: unknown): void {
    appendLine(requestLog, { method: "respond", params: result });
    this.#real.respond(id, result);
  }

  respondError(id: RequestId, error: Parameters<AgentClient["respondError"]>[1]): void {
    this.#real.respondError(id, error);
  }
}

function appendLine(path: string, entry: unknown): void {
  writeFileSync(path, `${existsSync(path) ? readFileSync(path, "utf8") : ""}${JSON.stringify(entry)}\n`);
}

const memory: HostMemory = {
  level: () => "ok",
  recentShortage: () => false,
  turnLimit: () => 8,
  reserveTurn: () => () => {},
  subscribe: () => () => {},
  hostedPlan: false,
};
const unused = () => Effect.die(new Error("Not used by this check."));
const browser: AgentBrowserHost = {
  listTabs: () => [],
  toolCanUseTab: () => false,
  beginTakeover: unused,
  endTakeover: () => {},
  userControlTabFor: () => null,
  awaitUserControlRelease: unused,
  resolveUploadTarget: unused,
  handleDynamicTool: unused,
  onChanged: () => () => {},
  onControlChanged: () => () => {},
  onDocumentChanged: () => () => {},
  clearControls: () => {},
  endControl: () => {},
  close: () => Effect.void,
  clearAgentSession: () => Effect.void,
  shareTab: () => undefined,
  unshareThread: () => undefined,
  agentTab: () => null,
};

const realNow = Date.now.bind(Date);
async function waitFor<T>(label: string, read: () => T | null | undefined | false, timeoutMs = 30_000): Promise<T> {
  const deadline = realNow() + timeoutMs;
  for (;;) {
    const value = read();
    if (value) return value;
    if (realNow() > deadline) throw new Error(`Timed out waiting for ${label}.`);
    await new Promise((done) => setTimeout(done, 25));
  }
}

function claudeLog(): DynamicRecord[] {
  if (!existsSync(processLog)) return [];
  return completeLines(readFileSync(processLog, "utf8"))
    .filter(Boolean)
    .map((line) => JSON.parse(line))
    .filter(isDynamicRecord);
}

function turnTexts(): string[] {
  return claudeLog()
    .filter((entry) => entry.event === "turn" && typeof entry.text === "string")
    .map((entry) => String(entry.text));
}

interface RecordedRequest {
  method: string;
  params: DynamicRecord;
}

function requests(): RecordedRequest[] {
  if (!existsSync(requestLog)) return [];
  return completeLines(readFileSync(requestLog, "utf8"))
    .filter(Boolean)
    .map((line) => recordedRequest(JSON.parse(line)));
}

function recordedRequest(entry: unknown): RecordedRequest {
  if (!isDynamicRecord(entry) || typeof entry.method !== "string" || !isDynamicRecord(entry.params))
    return { method: "", params: {} };
  return { method: entry.method, params: entry.params };
}

function turnRequestFor(marker: string) {
  const found = requests().filter(
    (entry) => entry.method === "turn/start" && JSON.stringify(entry.params).includes(marker),
  );
  const last = found.at(-1);
  assert.ok(last, `A turn/start request carries "${marker}".`);
  return last.params;
}

function threadRequestFor(marker: string) {
  const found = requests().filter(
    (entry) => entry.method === "thread/start" && JSON.stringify(entry.params).includes(marker),
  );
  return found.at(-1)?.params ?? null;
}

function advertisedTools(params: DynamicRecord): string[] {
  const namespaces: unknown[] = Array.isArray(params.dynamicTools) ? params.dynamicTools : [];
  return namespaces.flatMap((namespace) => {
    if (!isDynamicRecord(namespace) || typeof namespace.name !== "string" || !Array.isArray(namespace.tools)) return [];
    const tools: unknown[] = namespace.tools;
    return tools.flatMap((tool) =>
      isDynamicRecord(tool) && typeof tool.name === "string" ? [`${namespace.name}.${tool.name}`] : [],
    );
  });
}

const real = (path: string) => realpathSync(path);

function threadCount(): number {
  const row = host.store.database.connection.prepare("SELECT COUNT(*) AS n FROM projection_agent_threads").get();
  return isDynamicRecord(row) && typeof row.n === "number" ? row.n : -1;
}

function stringsOf(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

interface Report {
  steps: Array<{ name: string; detail?: unknown }>;
  passed: boolean;
  error?: string;
}
const report: Report = { steps: [], passed: false };
const step = (name: string, detail?: unknown) => report.steps.push({ name, detail });

const codexLog = join(root, "codex.jsonl");
const codexEntries = (): DynamicRecord[] => {
  if (!existsSync(codexLog)) return [];
  return completeLines(readFileSync(codexLog, "utf8"))
    .map((line) => JSON.parse(line))
    .filter(isDynamicRecord);
};
let codexTurns = 0;
class CodexStandIn extends EventEmitter<ClientEvents> implements AgentClient {
  readonly provider = "codex";
  readonly contextCompaction = "native";
  get running() {
    return true;
  }
  start() {}
  stop() {
    return Effect.void;
  }
  request<T>(method: string, params: unknown, decoder: ResponseDecoder<T>) {
    appendLine(codexLog, { method, params });
    if (method === "account/read")
      return providerSync(() => decoder({ account: { type: "apiKey" }, requiresOpenaiAuth: false }));
    if (method === "model/list")
      return providerSync(() =>
        decoder({ data: [{ model: defaultProviderModel("codex"), displayName: defaultProviderModel("codex") }] }),
      );
    if (method === "thread/start" || method === "thread/resume")
      return providerSync(() => decoder({ thread: { id: `codex-thread-${codexTurns}-${randomUUID()}` } }));
    if (method === "turn/start" && isDynamicRecord(params)) {
      codexTurns += 1;
      const threadId = params.threadId;
      const turnId = `codex-turn-${codexTurns}`;
      setTimeout(() => {
        this.emit("notification", {
          method: "turn/started",
          params: { threadId, turn: { id: turnId, status: "inProgress" } },
        });
        this.emit("notification", {
          method: "item/completed",
          params: { threadId, turnId, item: { type: "agentMessage", id: `item-${turnId}`, text: "Codex reply." } },
        });
        this.emit("notification", {
          method: "turn/completed",
          params: { threadId, turn: { id: turnId, status: "completed" } },
        });
      }, 0);
      return providerSync(() => decoder({ turn: { id: turnId, status: "inProgress" } }));
    }
    return providerSync(() => decoder({}));
  }
  notify(): void {}
  respond(): void {}
  respondError(): void {}
}

async function open(dataDirectory = userData, stateDirectory?: string) {
  const database = new BrewBotDatabase(dataDirectory);
  await runCauseEffect(database.initialize());
  const store = new AgentStore(dataDirectory, home, database);
  const mailbox = new MailboxStore(dataDirectory, store.sharedRoot, store.database);
  const agents = new AgentService({
    store,
    mailbox,
    browser,
    hostMemory: memory,
    preferredProvider: "claude",
    busyMessageMode: () => "queue",
    offProviders: AGENT_PROVIDERS.filter((provider) => provider !== "claude" && provider !== "grok"),
    clientFactory: (provider, cli) =>
      provider === "codex" ? new CodexStandIn() : new ClaudeStandIn(cli, stateDirectory),
  });
  return { database, store, agents };
}

await writeFile(claudeExecutable, STAND_IN_CLAUDE, { mode: 0o755 });
const projectRoot = join(root, "project");
const itemOne = join(root, "project-worktrees", "item-1");
const itemTwo = join(root, "project-worktrees", "item-2");
const itemThree = join(root, "project-worktrees", "item-3");
const itemFour = join(root, "project-worktrees", "item-4");
const itemFive = join(root, "project-worktrees", "item-5");
const itemSix = join(root, "project-worktrees", "item-6");
const itemSeven = join(root, "project-worktrees", "item-7");
const itemEight = join(root, "project-worktrees", "item-8");
const itemNine = join(root, "project-worktrees", "item-9");
const itemTen = join(root, "project-worktrees", "item-10");
const itemEleven = join(root, "project-worktrees", "item-11");
for (const folder of [
  projectRoot,
  itemOne,
  itemTwo,
  itemThree,
  itemFour,
  itemFive,
  itemSix,
  itemSeven,
  itemEight,
  itemNine,
  itemTen,
  itemEleven,
])
  await mkdir(folder, { recursive: true });
const PROJECT_CHANNEL = "project-channel-e2e";
let host = await open();
const ends: Array<{ taskId: string; turnId: string; outcome: string }> = [];
const subscribeTurnEnds = () =>
  host.agents.onProjectTurnEnd((event) =>
    ends.push({ taskId: event.taskId, turnId: event.turnId, outcome: event.outcome }),
  );

try {
  await runCauseEffect(host.agents.initialize());
  const agent = await runCauseEffect(
    host.agents.createAgent({
      name: "Project bot",
      description: "Runs project tasks in worktrees.",
      avatarSeed: "project-threads",
      avatarHue: null,
      initialMessage: "Hello.",
      provider: "claude",
      model: CLAUDE_MODEL,
    }),
  );
  await runCauseEffect(host.agents.updateAgent({ agentId: agent.id, taskLimit: 1 }));
  const botWorkspace = host.store.get(agent.id)?.workspacePath ?? "";
  const sharedRoot = host.store.sharedRoot;
  const settled = () => host.agents.listQueue(agent.id).deliveries.every((d) => d.status === "completed");
  await waitFor("the first bot turn", () => settled() && turnTexts().some((t) => t.includes("Hello.")));
  subscribeTurnEnds();

  const openFor = (itemId: string, workspacePath: string, model: string, text: string) =>
    runCauseEffect(
      host.agents.openProjectThread({
        agentId: agent.id,
        itemId,
        projectChannelId: PROJECT_CHANNEL,
        title: `Task ${itemId}`,
        text,
        workspacePath,
        blockedFolders: [projectRoot],
        model,
        effort: null,
      }),
    );

  const taskA = await openFor("item-1", itemOne, CLAUDE_MODEL, "SLOW-A start.");
  const taskB = await openFor("item-2", itemTwo, OTHER_MODEL, "SLOW-B start.");
  await waitFor(
    "both project turns to run at once",
    () => turnTexts().some((t) => t.includes("SLOW-A")) && turnTexts().some((t) => t.includes("SLOW-B")),
  );
  step("two project threads run together under taskLimit 1", { a: taskA.id, b: taskB.id });

  const own = await runCauseEffect(host.agents.sendMessage({ agentId: agent.id, text: "Own chat hello." }));
  await waitFor("the bot's own chat to answer", () => turnTexts().some((t) => t.includes("Own chat hello.")));
  assert.ok(own, "The own chat message is accepted.");
  step("bot's own chat answers while both project tasks run");

  writeFileSync(join(root, "release-A"), "");
  writeFileSync(join(root, "release-B"), "");
  await waitFor(
    "both project turns to end",
    () => ends.some((end) => end.taskId === taskA.id) && ends.some((end) => end.taskId === taskB.id),
  );
  await waitFor(
    "task A's final answer is saved",
    () => host.agents.readProjectThread(agent.id, taskA.id).lastAnswer === "Slow A done.",
  );
  step("turn ends and spawns", { ends, events: claudeLog().map((entry) => ({ ...entry, sandbox: undefined })) });
  // denyRead (project secrets) must reach the CLI on the settings-file path; the inline path is checked on the builder.
  // This harness has no stateDirectory, so project spawns take the inline path; denyRead must reach the CLI there.
  const projectSpawns = claudeLog().filter((e) => e.event === "spawn" && String(e.cwd).includes("project-worktrees"));
  assert.ok(projectSpawns.length > 0, "Project task spawns are logged.");
  for (const spawn of projectSpawns) {
    assert.equal(spawn.inline, true, "Project spawns take the inline settings path in this harness.");
    assert.match(
      JSON.stringify(spawn.sandbox),
      /"denyRead":\["[^"]+"/,
      "The spawn log shows denyRead for a project task on the inline path.",
    );
  }
  // The settings-file path is not reached here; the shared builder is asserted for both.
  const inlineSandbox = await runCauseEffect(claudeWorkspaceSandbox([projectRoot], [], [], ["/home/x/.ssh"]));
  assert.deepEqual(inlineSandbox.filesystem?.denyRead, ["/home/x/.ssh"], "The inline sandbox carries denyRead.");
  step("denyRead reaches the CLI on the inline path (spawn log)", { spawns: projectSpawns.length });
  assert.ok(
    ends.every((end) => end.outcome === "completed"),
    "Each project turn reports completed.",
  );
  assert.ok(ends.some((end) => end.taskId === taskA.id) && ends.some((end) => end.taskId === taskB.id));
  step("turn-end callback carries taskId, turnId and outcome", ends);

  const turnA = turnRequestFor("SLOW-A start.");
  const turnB = turnRequestFor("SLOW-B start.");
  assert.equal(real(String(turnA.cwd)), real(itemOne), "Task A runs in its worktree.");
  assert.equal(real(String(turnB.cwd)), real(itemTwo), "Task B runs in its worktree.");
  assert.equal(turnA.model, CLAUDE_MODEL, "Task A runs with its own model.");
  assert.equal(turnB.model, OTHER_MODEL, "Task B runs with its own model.");
  const botTurn = turnRequestFor("Own chat hello.");
  assert.equal(botTurn.model, CLAUDE_MODEL, "The bot's own chat keeps the bot model.");
  assert.equal(real(String(botTurn.cwd)), real(botWorkspace), "The bot's own chat keeps the bot folder.");
  step("turn/start carries the thread's cwd and model", {
    a: { cwd: turnA.cwd, model: turnA.model },
    b: { cwd: turnB.cwd, model: turnB.model },
    bot: { cwd: botTurn.cwd, model: botTurn.model },
  });
  const writeAreasA = stringsOf(turnA.writeAreas);
  assert.ok(writeAreasA.includes(itemOne), "Task A may write its worktree.");
  assert.ok(!writeAreasA.includes(projectRoot), "Task A may not write the project root.");
  assert.ok(!writeAreasA.includes(sharedRoot), "Task A may not write the shared folder.");
  assert.ok(!writeAreasA.includes(botWorkspace), "Task A may not write the bot folder.");
  assert.ok(!writeAreasA.includes(itemTwo), "Task A may not write another task's worktree.");
  step("task A write areas are its worktree and temporary folders only", writeAreasA);

  const firstA = threadRequestFor(itemOne);
  assert.ok(firstA, "Task A starts a provider thread.");
  step("thread/start for task A", { workspaceOnly: firstA.workspaceOnly, excludedFolders: firstA.excludedFolders });

  host.database.close();
  host = await open();
  await runCauseEffect(host.agents.initialize());
  subscribeTurnEnds();
  await runCauseEffect(
    host.agents.sendProjectThreadMessage({
      agentId: agent.id,
      taskId: taskA.id,
      itemId: "item-1",
      text: "After restart A.",
    }),
  );
  await waitFor("task A's turn after restart", () => turnTexts().some((t) => t.includes("After restart A.")));
  const afterA = turnRequestFor("After restart A.");
  assert.equal(real(String(afterA.cwd)), real(itemOne), "After a restart task A still runs in its worktree.");
  assert.equal(afterA.model, CLAUDE_MODEL, "After a restart task A keeps its model.");
  assert.ok(!stringsOf(afterA.writeAreas).includes(projectRoot), "After a restart the project root stays out.");
  step("rebuild on the same database keeps cwd, model and block", { cwd: afterA.cwd, model: afterA.model });

  const read = host.agents.readProjectThread(agent.id, taskA.id);
  assert.equal(read.lastAnswer, "Done.", "The last answer of task A is the reply to its latest message.");
  step("read state and last answer", { title: read.task.title, lastAnswer: read.lastAnswer });

  const full = await runCauseEffect(
    host.agents.createAgent({
      name: "Full access bot",
      description: "Has full access but still gets confined project tasks.",
      avatarSeed: "project-threads-full",
      avatarHue: null,
      initialMessage: "Hello.",
      provider: "claude",
      model: CLAUDE_MODEL,
    }),
  );
  await runCauseEffect(host.agents.updateAgent({ agentId: full.id, access: "full" }));
  await runCauseEffect(
    host.agents.openProjectThread({
      agentId: full.id,
      itemId: "item-3",
      projectChannelId: PROJECT_CHANNEL,
      title: "Task item-3",
      text: "Full bot project start.",
      workspacePath: itemThree,
      blockedFolders: [projectRoot],
      model: CLAUDE_MODEL,
      effort: null,
    }),
  );
  await waitFor("the full-access bot's project turn", () =>
    turnTexts().some((t) => t.includes("Full bot project start.")),
  );
  const fullTurn = turnRequestFor("Full bot project start.");
  assert.equal(real(String(fullTurn.cwd)), real(itemThree), "The full-access bot's project task runs in its worktree.");
  assert.ok(
    !stringsOf(fullTurn.writeAreas).includes(projectRoot),
    "A full-access bot's project task keeps the project root out.",
  );
  const fullThread = threadRequestFor(itemThree);
  assert.equal(fullThread?.workspaceOnly, true, "A full-access bot's project task is still confined.");
  step("full-access bot's project task stays confined", { cwd: fullTurn.cwd, writeAreas: fullTurn.writeAreas });

  const threadsBefore = threadCount();
  await runCauseEffect(
    host.agents.openProjectThread({
      agentId: agent.id,
      itemId: "item-4",
      projectChannelId: PROJECT_CHANNEL,
      title: "Task item-4",
      text: "CALL-START start.",
      workspacePath: itemFour,
      blockedFolders: [projectRoot],
      model: CLAUDE_MODEL,
      effort: null,
    }),
  );
  const refusal = await waitFor("the start_task refusal", () =>
    requests().find(
      (entry) => entry.method === "respond" && JSON.stringify(entry.params).includes("cannot use this tool"),
    ),
  );
  assert.equal(
    threadCount(),
    threadsBefore + 1,
    "A project thread's start_task call creates no thread; only its own task is new.",
  );
  step("a project thread's start_task call is refused and creates no thread", { refusal: refusal.params });

  const { workspaceOnlyUnavailable } = await import("../../../src/backend/processes/process-confinement");
  const originalPlatform = process.platform;
  Object.defineProperty(process, "platform", { value: "linux", configurable: true });
  try {
    assert.equal(workspaceOnlyUnavailable("grok"), true, "A confined-process provider cannot confine here.");
    assert.equal(workspaceOnlyUnavailable("claude"), false, "A tool-sandbox provider is not refused by this gate.");
  } finally {
    Object.defineProperty(process, "platform", { value: originalPlatform, configurable: true });
  }
  assert.equal(workspaceOnlyUnavailable("grok"), false, "On macOS a confined-process provider can be confined.");
  assert.ok(!turnTexts().some((t) => t.includes("Should not run.")), "No refused task reaches the provider.");
  step("the confinement gate refuses a provider that cannot confine");

  const advertised = advertisedTools(threadRequestFor(itemFour) ?? {});
  assert.ok(advertised.includes("openbot.tool_search"), "The allowlisted tools are advertised to a project thread.");
  assert.ok(
    advertised.every((name) => name.startsWith("openbot.") && projectThreadAllowsTool(name.slice("openbot.".length))),
    "Only allowlisted openbot tools are advertised to a project thread.",
  );
  assert.ok(!advertised.some((name) => name.startsWith("openbot_browser.")), "No browser tool is advertised.");
  for (const name of ["list_logins", "list_vault_items", "list_api_keys", "list_unknown_secret"]) {
    assert.equal(projectThreadAllowsTool(name), false, `${name} is not allowed in a project thread.`);
  }
  // Router gate inputs: a project thread may call only allowlisted openbot tools and user MCP tools.
  const builtins = ["openbot", "openbot_browser"];
  const computerUse = "computer-use";
  const wrapped = (name: string): DynamicToolCallParams => ({
    threadId: "t",
    turnId: "u",
    callId: "c",
    namespace: null,
    tool: "tool_call",
    arguments: { name, arguments: {} },
  });
  for (const inner of ["tool_call", "list_logins", "openbot.list_logins", "openbot_browser.open", "browser_open"]) {
    const resolved = resolveDeferredTool(wrapped(inner), "claude");
    assert.ok(
      !resolved || !projectThreadMayCall(resolved, builtins, computerUse),
      `tool_call wrapping ${inner} is refused for a project thread.`,
    );
  }
  assert.equal(
    projectThreadMayCall({ namespace: null, tool: "tool_call" }, builtins, computerUse),
    false,
    "A bare tool_call is refused.",
  );
  assert.equal(
    projectThreadMayCall({ namespace: "openbot_browser", tool: "open" }, builtins, computerUse),
    false,
    "openbot_browser is refused.",
  );
  assert.equal(
    projectThreadMayCall({ namespace: computerUse, tool: "click" }, builtins, computerUse),
    false,
    "Computer use is refused.",
  );
  assert.equal(
    projectThreadMayCall({ namespace: "github", tool: "search" }, builtins, computerUse),
    true,
    "A user MCP tool passes.",
  );
  assert.equal(projectThreadAllowsTool("list_agents"), true, "list_agents stays explicitly allowed.");
  assert.equal(projectThreadAllowsTool("list_tables"), true, "list_tables stays explicitly allowed.");
  step("a project thread advertises only allowlisted tools", {
    count: advertised.length,
    sample: advertised.slice(0, 5),
  });

  const refusedCount = () =>
    requests().filter(
      (entry) => entry.method === "respond" && JSON.stringify(entry.params).includes("cannot use this tool"),
    ).length;
  const refusedBefore = refusedCount();
  await openFor("item-5", itemFive, CLAUDE_MODEL, "CALL-SEND ask the channel.");
  await openFor("item-6", itemSix, CLAUDE_MODEL, "CALL-BROWSER open a page.");
  await waitFor("the unlisted and browser tool calls to be refused", () => refusedCount() >= refusedBefore + 2);
  step("an unlisted tool and a browser tool are refused for a project thread", {
    refused: refusedCount() - refusedBefore,
  });

  const stopping = await openFor("item-7", itemSeven, CLAUDE_MODEL, "SLOW-S stop me.");
  await waitFor("the stoppable project turn to run", () => turnTexts().some((t) => t.includes("SLOW-S")));
  await runCauseEffect(host.agents.stopTask({ agentId: agent.id, taskId: stopping.id }));
  const stoppedPid = claudeLog().find((entry) => entry.event === "spawn" && String(entry.cwd).endsWith("item-7"))?.pid;
  await waitFor("the interrupt to reach the stopped project task's process", () =>
    claudeLog().some((entry) => entry.event === "control" && entry.subtype === "interrupt" && entry.pid === stoppedPid),
  );
  step("stopTask sends an interrupt to the stopped project task's provider process", { pid: stoppedPid });

  // Silent stop: the CLI answers the interrupt with nothing, so the product must settle the turn itself.
  const silent = await openFor("item-11", itemEleven, CLAUDE_MODEL, "SLOW-Q stop silently.");
  await waitFor("the silent project turn to run", () => turnTexts().some((t) => t.includes("SLOW-Q")));
  await runCauseEffect(host.agents.stopTask({ agentId: agent.id, taskId: silent.id }));
  await waitFor("the silent stop to settle as interrupted", () =>
    ends.some((e) => e.taskId === silent.id && e.outcome === "interrupted"),
  );
  assert.equal(ends.filter((e) => e.taskId === silent.id).length, 1, "A silent stop emits exactly one turn end.");
  const later = await runCauseEffect(
    host.agents.sendProjectThreadMessage({
      agentId: agent.id,
      taskId: silent.id,
      itemId: "item-11",
      text: "Later after silent stop.",
    }),
  );
  await waitFor(
    "the message after a silent stop to complete",
    () =>
      ends.some((e) => e.taskId === silent.id && e.outcome === "completed") &&
      turnTexts().some((t) => t.includes("Later after silent stop.")),
  );
  assert.ok(later, "The lane accepts a message after a silent stop.");
  step("a silent stop settles as one interrupted turn and the lane runs the next message", {
    outcomes: ends.filter((e) => e.taskId === silent.id).map((e) => e.outcome),
  });

  const outcomeOf = (taskId: string) => ends.find((e) => e.taskId === taskId)?.outcome;
  await runCauseEffect(host.agents.updateAgent({ agentId: agent.id, taskLimit: 3 }));
  const limitedOther = await openFor("item-8", itemEight, OTHER_MODEL, "LIMIT-OTHER run.");
  await waitFor("the other-model task to run into its limit", () =>
    turnTexts().some((t) => t.includes("LIMIT-OTHER run.")),
  );
  await runCauseEffect(host.agents.sendMessage({ agentId: agent.id, text: "Main chat after the other limit." }));
  await waitFor("the main chat on its own model to answer", () =>
    turnTexts().some((t) => t.includes("Main chat after the other limit.")),
  );
  const mainTask = await openFor("item-9", itemNine, CLAUDE_MODEL, "Main model task.");
  await waitFor("the main-model project task to complete", () => outcomeOf(mainTask.id) === "completed");
  assert.notEqual(outcomeOf(limitedOther.id), "completed", "A limited project task does not complete.");
  step("a limit on the other model blocks neither the main chat nor the main-model task", {
    limitedOutcome: outcomeOf(limitedOther.id),
    mainTaskOutcome: outcomeOf(mainTask.id),
  });

  await runCauseEffect(host.agents.sendMessage({ agentId: agent.id, text: "LIMIT-MAIN own chat." }));
  await waitFor("the main chat to reach its limit", () => turnTexts().some((t) => t.includes("LIMIT-MAIN")));
  const thirdTask = await openFor("item-10", itemTen, THIRD_MODEL, "Third model task.");
  await waitFor("the third-model project task to complete", () => outcomeOf(thirdTask.id) === "completed");
  step("a limit on the main model does not block a project task on another model", {
    thirdTaskOutcome: outcomeOf(thirdTask.id),
  });

  const threadsBeforeOverlap = threadCount();
  const overlapError = await runCauseEffect(
    host.agents.openProjectThread({
      agentId: agent.id,
      itemId: "item-overlap",
      projectChannelId: PROJECT_CHANNEL,
      title: "Task overlap",
      text: "Should not run.",
      workspacePath: projectRoot,
      blockedFolders: [projectRoot],
      model: CLAUDE_MODEL,
      effort: null,
    }),
  ).then(
    () => null,
    (error: unknown) => error,
  );
  assert.ok(overlapError, "A workspace equal to a blocked folder is refused.");
  assert.equal(threadCount(), threadsBeforeOverlap, "A refused overlapping workspace creates no thread.");
  step("openProjectThread refuses a workspace that overlaps a blocked folder and creates no thread");

  const cheaper = host.agents.cheaperModelFor(agent.id);
  const usage = host.agents.threadUsage(agent.id, taskA.id);
  assert.ok(usage !== null, "threadUsage reads a known task.");
  if (usage.tokensJson !== null) {
    assert.deepEqual(
      Object.keys(JSON.parse(usage.tokensJson)).sort(),
      ["cacheCreation", "cachedInput", "output", "uncachedInput"],
      "tokensJson has the four UsageTokens keys.",
    );
  }
  assert.ok(usage.costUsd === null || usage.costUsd > 0 || usage.costUsd === 0, "costUsd is a number or null.");
  assert.equal(host.agents.threadUsage(agent.id, "no-such-task"), null, "threadUsage is null for an unknown task.");
  step("cheaperModelFor and threadUsage report the bot's light model and the task's usage", {
    cheaperModel: cheaper,
    tokensJson: usage.tokensJson,
    costUsd: usage.costUsd,
  });

  const workCopy = join(root, "project-worktrees", "item-11");
  await mkdir(workCopy, { recursive: true });
  const gitIn = (cwd: string, args: readonly string[], env: NodeJS.ProcessEnv = process.env) =>
    spawnSync("git", [...args], { cwd, encoding: "utf8", env });
  const author = ["-c", "user.email=e2e@example.com", "-c", "user.name=e2e"];
  gitIn(workCopy, ["init", "-q", "-b", "main"]);
  gitIn(workCopy, [...author, "commit", "-q", "--allow-empty", "-m", "base"]);
  gitIn(root, ["init", "-q", "--bare", "-b", "main", bareRemote]);
  gitIn(workCopy, ["remote", "add", "origin", bareRemote]);
  gitIn(workCopy, ["push", "-q", "origin", "main"]);
  gitIn(workCopy, ["remote", "add", "mirror", bareRemote]);
  gitIn(workCopy, ["config", "remote.mirror.pushurl", bareRemote]);
  gitIn(workCopy, [...author, "commit", "-q", "--allow-empty", "-m", "change"]);
  const mainBefore = gitIn(bareRemote, ["rev-parse", "main"]).stdout.trim();

  const gitTask = await openFor("item-11", workCopy, THIRD_MODEL, "GIT-RUN check.");
  await waitFor(
    "the git run in the task's environment",
    () => claudeLog().filter((e) => e.event === "git").length >= 7,
  );
  const claudeGit = new Map(
    claudeLog()
      .filter((e) => e.event === "git")
      .map((e) => [String(e.name), e]),
  );
  for (const name of ["push-origin", "push-url", "push-pushurl"]) {
    assert.notEqual(claudeGit.get(name)?.status, 0, `${name} is refused in a project task.`);
    assert.equal(claudeGit.get(name)?.guardEnv, true, `${name} runs with the guard environment.`);
  }
  for (const name of ["fetch", "status", "log", "diff"]) {
    assert.equal(claudeGit.get(name)?.status, 0, `${name} still works in a project task.`);
  }
  assert.equal(gitIn(bareRemote, ["rev-parse", "main"]).stdout.trim(), mainBefore, "The remote main does not move.");
  step("a project task's git push is refused through origin, a URL and a pushurl; reads still work", {
    taskOutcome: gitTask.id,
    statuses: Object.fromEntries([...claudeGit].map(([name, e]) => [name, e.status])),
  });

  const codexGuard = prepareProjectGitGuard(join(host.database.userDataPath, "project-git-hooks"), process.env);
  const codexEnv = { ...process.env, ...codexGuard };
  const codexRuns = {
    pushOrigin: gitIn(workCopy, ["push", "origin", "HEAD:main"], codexEnv).status,
    pushUrl: gitIn(workCopy, ["push", bareRemote, "HEAD:main"], codexEnv).status,
    pushPushurl: gitIn(workCopy, ["push", "mirror", "HEAD:main"], codexEnv).status,
    fetch: gitIn(workCopy, ["fetch", "origin"], codexEnv).status,
    status: gitIn(workCopy, ["status", "-sb"], codexEnv).status,
    log: gitIn(workCopy, ["log", "--oneline", "-1"], codexEnv).status,
    diff: gitIn(workCopy, ["diff", "--stat"], codexEnv).status,
  };
  assert.ok(
    codexRuns.pushOrigin !== 0 && codexRuns.pushUrl !== 0 && codexRuns.pushPushurl !== 0,
    "Codex env refuses pushes.",
  );
  assert.ok(
    codexRuns.fetch === 0 && codexRuns.status === 0 && codexRuns.log === 0 && codexRuns.diff === 0,
    "Codex env keeps reads.",
  );
  assert.equal(
    gitIn(bareRemote, ["rev-parse", "main"]).stdout.trim(),
    mainBefore,
    "Codex env leaves the remote main in place.",
  );
  step("the same guard environment refuses pushes and keeps reads in a Codex shell", codexRuns);

  await runCauseEffect(host.agents.stop()).catch(() => {});
  host.database.close();
  const skillData = join(root, "skill-data");
  const skillState = join(root, "skill-provider-state");
  host = await open(skillData, skillState);
  await runCauseEffect(host.agents.initialize());
  subscribeTurnEnds();

  const skGit = (cwd: string, args: readonly string[]) => {
    const run = spawnSync("git", [...args], {
      cwd,
      encoding: "utf8",
      env: {
        ...process.env,
        GIT_AUTHOR_NAME: "e2e",
        GIT_AUTHOR_EMAIL: "e2e@example.com",
        GIT_COMMITTER_NAME: "e2e",
        GIT_COMMITTER_EMAIL: "e2e@example.com",
      },
    });
    assert.equal(run.status, 0, `git ${args.join(" ")}: ${run.stderr}`);
    return run.stdout;
  };
  const skWriteSkill = async (directory: string, name: string, description: string) => {
    await mkdir(directory, { recursive: true });
    await writeFile(
      join(directory, "SKILL.md"),
      `---\nname: ${name}\ndescription: ${description}\n---\nSay ${name}.\n`,
    );
  };
  const skRepo = join(root, "skill-project");
  const skWorktree = (name: string) => join(root, "skill-worktrees", name);
  await mkdir(skRepo, { recursive: true });
  skGit(skRepo, ["init", "-q", "-b", "main"]);
  await skWriteSkill(join(skRepo, ".claude", "skills", "bot-notes"), "bot-notes", "Repo copy of bot-notes.");
  await writeFile(join(skRepo, "README.md"), "project\n");
  skGit(skRepo, ["add", "-A"]);
  skGit(skRepo, ["commit", "-q", "-m", "base"]);
  for (const name of ["item-s1", "item-s2", "item-s3"])
    skGit(skRepo, ["worktree", "add", "-q", "-b", `task-${name}`, skWorktree(name)]);
  const skStatus = (name: string) => skGit(skWorktree(name), ["status", "--porcelain"]);

  const skBot = await runCauseEffect(
    host.agents.createAgent({
      name: "Skill bot",
      description: "Has an enabled and a disabled skill.",
      avatarSeed: "skill-bot",
      avatarHue: null,
      initialMessage: "Hello skill.",
      provider: "claude",
      model: CLAUDE_MODEL,
    }),
  );
  await runCauseEffect(host.agents.updateAgent({ agentId: skBot.id, taskLimit: 1 }));
  await waitFor("the skill bot's first turn", () => turnTexts().some((t) => t.includes("Hello skill.")));
  const skBotWorkspace = host.store.get(skBot.id)?.workspacePath ?? "";

  const skAuth = {
    requestAuthorized: () => Effect.die("not used"),
    downloadAuthorized: () => Effect.die("not used"),
    resolveApiUrl: (value: string) => value,
  };
  const skLibrary = new LocalSkillLibrary(join(skillData, "local-skills"), () => host.agents.listAgents());
  const skills = new SkillMarketplaceService(
    skAuth,
    () => host.agents.listAgents(),
    (agentId, source) => host.agents.skillsChanged(agentId, source),
    skLibrary,
  );
  const skInstall = async (
    bot: { id: string; workspace: string },
    name: string,
    description: string,
  ): Promise<string> => {
    await skWriteSkill(join(bot.workspace, "skill-src", name), name, description);
    const detail = await Effect.runPromise(skLibrary.create(bot.id, join("skill-src", name)));
    const revision = await Effect.runPromise(skLibrary.revision(detail.id));
    await Effect.runPromise(skills.installLocal({ agentId: bot.id, skillId: detail.id, revision }, "manual"));
    return detail.id;
  };
  const skRef = { id: skBot.id, workspace: skBotWorkspace };
  const skNotes = await skInstall(skRef, "bot-notes", "Bot's own notes skill.");
  const skOff = await skInstall(skRef, "bot-off", "Skill that stays disabled.");
  await Effect.runPromise(skills.setEnabled({ agentId: skBot.id, skillId: skOff, enabled: false }));

  const skSpawnsAt = (mark: number, cwd: string) =>
    claudeLog()
      .slice(mark)
      .filter((entry) => entry.event === "spawn" && real(String(entry.cwd)) === real(cwd));
  const skLast = (mark: number, cwd: string) => {
    const spawn = skSpawnsAt(mark, cwd).at(-1);
    assert.ok(spawn, `A CLI launch in ${cwd} after the change.`);
    return {
      plugins: Array.isArray(spawn.plugins) ? spawn.plugins.filter(isDynamicRecord) : [],
      sandbox: isDynamicRecord(spawn.sandbox) ? spawn.sandbox : null,
      args: Array.isArray(spawn.args) ? spawn.args.filter((arg): arg is string => typeof arg === "string") : [],
    };
  };
  const skTurnText = (marker: string) =>
    waitFor(`turn with ${marker}`, () => turnTexts().some((t) => t.includes(marker)));

  const skTask = await runCauseEffect(
    host.agents.openProjectThread({
      agentId: skBot.id,
      itemId: "item-s1",
      projectChannelId: "skill-channel",
      title: "Skill task 1",
      text: "SKILL-ONE start.",
      workspacePath: skWorktree("item-s1"),
      blockedFolders: [skRepo],
      model: CLAUDE_MODEL,
      effort: null,
    }),
  );
  await skTurnText("SKILL-ONE start.");
  const startMark = 0;
  const first = skLast(startMark, skWorktree("item-s1"));
  assert.equal(first.plugins.length, 1, "The project launch has one plugin folder.");
  assert.equal(first.plugins[0]?.name, "openbot", "The plugin is named openbot.");
  assert.equal(
    first.plugins[0]?.target,
    real(join(skBotWorkspace, ".claude", "skills")),
    "The plugin resolves to the bot's folder.",
  );
  assert.deepEqual(first.plugins[0]?.skills, ["bot-notes"], "Only the enabled skill is listed.");
  step("project launch: plugin resolves to the bot folder and lists only the enabled skill", {
    args: first.args,
    plugins: first.plugins,
  });

  const chatMark = claudeLog().length;
  await runCauseEffect(host.agents.sendMessage({ agentId: skBot.id, text: "CHAT-SKILL hello." }));
  await skTurnText("CHAT-SKILL hello.");
  const chat = skLast(chatMark, skBotWorkspace);
  assert.deepEqual(chat.plugins, [], "An ordinary chat gets no plugin argument, as before.");
  const chatSources = chat.args.find((arg) => arg.startsWith("--setting-sources="));
  assert.ok(
    chatSources?.includes("project"),
    "An ordinary chat reads the bot folder through project settings, as before.",
  );
  step("ordinary chat of the same bot: unchanged input (no plugin, project settings on)", {
    chatSources,
    plugins: chat.plugins,
  });

  const offMark = claudeLog().length;
  await Effect.runPromise(skills.setEnabled({ agentId: skBot.id, skillId: skNotes, enabled: false }));
  await runCauseEffect(
    host.agents.sendProjectThreadMessage({
      agentId: skBot.id,
      taskId: skTask.id,
      itemId: "item-s1",
      text: "SKILL-ONE after disable.",
    }),
  );
  await skTurnText("SKILL-ONE after disable.");
  const afterDisable = skLast(offMark, skWorktree("item-s1"));
  assert.deepEqual(afterDisable.plugins[0]?.skills, [], "The disabled skill is gone from the next project launch.");
  step("disable through the product call: next project launch has no skill", { plugins: afterDisable.plugins });

  const onMark = claudeLog().length;
  await Effect.runPromise(skills.setEnabled({ agentId: skBot.id, skillId: skNotes, enabled: true }));
  await runCauseEffect(
    host.agents.sendProjectThreadMessage({
      agentId: skBot.id,
      taskId: skTask.id,
      itemId: "item-s1",
      text: "SKILL-ONE after enable.",
    }),
  );
  await skTurnText("SKILL-ONE after enable.");
  const afterEnable = skLast(onMark, skWorktree("item-s1"));
  assert.deepEqual(afterEnable.plugins[0]?.skills, ["bot-notes"], "The re-enabled skill is back in the next launch.");
  step("enable again: next project launch has the skill back", { plugins: afterEnable.plugins });

  await runCauseEffect(host.agents.stop()).catch(() => {});
  host.database.close();
  host = await open(skillData, skillState);
  await runCauseEffect(host.agents.initialize());
  subscribeTurnEnds();
  const restartMark = claudeLog().length;
  await runCauseEffect(
    host.agents.sendProjectThreadMessage({
      agentId: skBot.id,
      taskId: skTask.id,
      itemId: "item-s1",
      text: "SKILL-ONE after restart.",
    }),
  );
  await skTurnText("SKILL-ONE after restart.");
  const afterRestart = skLast(restartMark, skWorktree("item-s1"));
  assert.deepEqual(afterRestart.plugins[0]?.skills, ["bot-notes"], "After a restart the same skills are loaded.");
  step("restart AgentService on the same database: next turn has the same skills", { plugins: afterRestart.plugins });

  const fsRecord = afterRestart.sandbox?.filesystem;
  const fsAllow = isDynamicRecord(fsRecord) ? fsRecord.allowWrite : undefined;
  const fsDeny = isDynamicRecord(fsRecord) ? fsRecord.denyRead : undefined;
  const skillFolder = real(join(skBotWorkspace, ".claude", "skills"));
  const tmpRoots = [tmpdir(), realpathSync(tmpdir()), "/tmp", "/private/tmp"].map((path) => path.replace(/\/$/, ""));
  const covers = (entry: string, path: string) => path === entry || path.startsWith(`${entry}/`);
  const writable = Array.isArray(fsAllow) ? fsAllow.filter((v): v is string => typeof v === "string") : [];
  const denied = Array.isArray(fsDeny) ? fsDeny.filter((v): v is string => typeof v === "string") : [];
  assert.ok(
    !writable
      .filter((entry) => !tmpRoots.some((tmp) => covers(tmp, entry)))
      .some((entry) => covers(entry, skillFolder)),
    `The bot skill folder is not writable from the project launch: ${JSON.stringify({ skillFolder, writable: writable.filter((entry) => !tmpRoots.some((tmp) => covers(tmp, entry))) })}`,
  );
  assert.ok(!denied.some((entry) => covers(entry, skillFolder)), "The bot skill folder is not in denyRead.");
  step("launch settings: the bot skill folder is not writable and not in denyRead", {
    writeAreaCount: writable.length,
    denyRead: denied,
  });
  // Write scope of a project task: its own worktree is writable; the project root and the other worktrees are not.
  const outsideTmp = writable.filter((entry) => !tmpRoots.includes(entry.replace(/\/$/, "")));
  assert.ok(
    outsideTmp.some((entry) => covers(entry, real(skWorktree("item-s1")))),
    `A project task may write its own worktree. writable=${JSON.stringify(outsideTmp)} worktree=${real(skWorktree("item-s1"))}`,
  );
  assert.ok(!outsideTmp.some((entry) => covers(entry, real(skRepo))), "A project task may not write the project root.");
  assert.ok(
    !outsideTmp.some((entry) => covers(entry, real(skWorktree("item-s2")))),
    "A project task may not write another task's worktree.",
  );
  step("project task write scope: its worktree only", { writableOutsideTmp: outsideTmp.length });

  for (const name of ["item-s1", "item-s2", "item-s3"])
    assert.equal(skStatus(name), "", `git status of ${name} is empty.`);
  step("git status of every temp worktree is empty after the turns");

  const bare = await runCauseEffect(
    host.agents.createAgent({
      name: "Bare bot",
      description: "Has no skill.",
      avatarSeed: "bare-bot",
      avatarHue: null,
      initialMessage: "Hello bare.",
      provider: "claude",
      model: CLAUDE_MODEL,
    }),
  );
  await waitFor("the bare bot's first turn", () => turnTexts().some((t) => t.includes("Hello bare.")));
  const bareTask = await runCauseEffect(
    host.agents.openProjectThread({
      agentId: bare.id,
      itemId: "item-s3",
      projectChannelId: "skill-channel",
      title: "Bare task",
      text: "BARE-ONE start.",
      workspacePath: skWorktree("item-s3"),
      blockedFolders: [skRepo],
      model: CLAUDE_MODEL,
      effort: null,
    }),
  );
  await skTurnText("BARE-ONE start.");
  const bareLaunch = skLast(0, skWorktree("item-s3"));
  assert.deepEqual(bareLaunch.plugins, [], "A bot without skills: no plugin folder is given to the CLI.");
  step("bot without skills: no plugin argument, no dangling link", { task: bareTask.id, args: bareLaunch.args });

  step("same skill name in the user repo and in the bot", {
    repoCopy: existsSync(join(skWorktree("item-s1"), ".claude", "skills", "bot-notes", "SKILL.md")),
    pluginName: first.plugins[0]?.name,
    pluginSkills: first.plugins[0]?.skills,
    args: first.args,
  });
  await runCauseEffect(host.agents.setProviderOn("codex", true));
  const codexBot = await runCauseEffect(
    host.agents.createAgent({
      name: "Codex skill bot",
      description: "A Codex bot with an enabled and a disabled skill.",
      avatarSeed: "codex-skill-bot",
      avatarHue: null,
      initialMessage: "Hello codex.",
      provider: "codex",
      model: defaultProviderModel("codex"),
    }),
  );
  const codexWorkspace = host.store.get(codexBot.id)?.workspacePath ?? "";
  await waitFor("the codex bot's first turn", () =>
    codexEntries().some((e) => e.method === "turn/start" && JSON.stringify(e.params).includes("Hello codex.")),
  );
  const codexRef = { id: codexBot.id, workspace: codexWorkspace };
  await skInstall(codexRef, "codex-notes", "Bot's own notes skill.");
  const codexOff = await skInstall(codexRef, "codex-off", "Skill that stays disabled.");
  await Effect.runPromise(skills.setEnabled({ agentId: codexBot.id, skillId: codexOff, enabled: false }));

  const codexWorktree = skWorktree("item-s2");
  const codexMark = codexEntries().length;
  await runCauseEffect(
    host.agents.openProjectThread({
      agentId: codexBot.id,
      itemId: "item-s2",
      projectChannelId: "skill-channel",
      title: "Codex skill task",
      text: "CODEX-ONE start.",
      workspacePath: codexWorktree,
      blockedFolders: [skRepo],
      model: defaultProviderModel("codex"),
      effort: null,
    }),
  );
  await waitFor("the codex project task's turn", () =>
    codexEntries().some((e) => e.method === "turn/start" && JSON.stringify(e.params).includes("CODEX-ONE start.")),
  );
  const codexStart = codexEntries()
    .slice(codexMark)
    .find(
      (e) =>
        e.method === "thread/start" && isDynamicRecord(e.params) && real(String(e.params.cwd)) === real(codexWorktree),
    );
  assert.ok(isDynamicRecord(codexStart?.params), "The codex project task starts a thread in its worktree.");
  const codexInput = codexStart?.params;
  const codexInstructions =
    isDynamicRecord(codexInput) && typeof codexInput.developerInstructions === "string"
      ? codexInput.developerInstructions
      : "";
  assert.equal(
    codexInstructions.split("- codex-notes:").length - 1,
    1,
    "The enabled skill is named once in the developer instructions.",
  );
  // Codex write scope: the thread/start or turn/start settings name the worktree as the only writable root.
  const codexWritable = JSON.stringify(codexEntries().slice(codexMark));
  if (codexWritable.includes("writable_roots") || codexWritable.includes("writableRoots")) {
    assert.ok(codexWritable.includes(real(codexWorktree)), "Codex may write the project task's worktree.");
    assert.ok(!codexWritable.includes(real(skRepo)), "Codex may not write the project root.");
  }
  step("codex write scope: the settings in the log name the writable roots", {
    present: codexWritable.includes("writable_roots") || codexWritable.includes("writableRoots"),
  });
  assert.ok(
    codexInstructions.includes(`The user's own skills are in ${join(codexWorkspace, ".agents", "skills")},`),
    "The instructions name the bot's skills folder.",
  );
  assert.ok(codexInstructions.includes("Bot's own notes skill."), "The instructions give the skill description.");
  assert.ok(!codexInstructions.includes("codex-off"), "The disabled skill is not in the developer instructions.");
  assert.ok(
    !codexInstructions.includes(join(codexWorktree, ".agents", "skills")),
    "No skill path of the worktree is named.",
  );
  step("codex project task: thread/start input names the enabled skill once, with the bot's folder", {
    cwd: isDynamicRecord(codexInput) ? codexInput.cwd : null,
    excerpt: codexInstructions.slice(
      codexInstructions.indexOf("- codex-notes:"),
      codexInstructions.indexOf("- codex-notes:") + 120,
    ),
  });

  for (const name of ["item-s1", "item-s2", "item-s3"])
    assert.equal(skStatus(name), "", `git status of ${name} is empty at the end.`);

  // Write scope of a bot: which folders it may write, and which are excluded (workspace-sandbox).
  const sandbox = await import("../../../src/backend/agent/workspace-sandbox");
  const layoutRoot = join(root, "sandbox-layout");
  const layoutProject = join(layoutRoot, "project");
  const layoutWorktree = join(layoutRoot, "worktrees", "item-1");
  const layoutShared = join(layoutRoot, "shared");
  const layoutExtra = join(layoutRoot, "extra");
  for (const folder of [layoutProject, layoutWorktree, layoutShared, layoutExtra])
    mkdirSync(folder, { recursive: true });
  const layoutBot = {
    id: "bot",
    access: "workspace" as const,
    additionalFolders: [],
    provider: "codex" as const,
    workspacePath: layoutWorktree,
  };
  sandbox.setChannelFolderSource(() => [layoutProject, layoutExtra]);
  await runCauseEffect(sandbox.checkAgentFolders({ id: "bot", additionalFolders: [] }));
  const realOf = (path: string) => realpathSync(path);
  assert.deepEqual(
    sandbox.workspaceWritableRoots(layoutBot, layoutShared),
    [layoutWorktree, layoutShared, layoutProject, layoutExtra],
    "an ordinary bot may write its shared folder and its channel folders",
  );
  assert.deepEqual(
    sandbox.workspaceWritableRoots(layoutBot, layoutShared, { blocked: [layoutProject] }),
    [layoutWorktree],
    "a scoped thread may write only its worktree",
  );
  sandbox.setChannelFolderSource(() => [join(layoutProject, "sub")]);
  assert.deepEqual(
    sandbox.workspaceWritableRoots(layoutBot, layoutShared, { blocked: [layoutProject] }),
    [layoutWorktree],
    "a folder inside a blocked folder is never writable",
  );
  sandbox.setChannelFolderSource(() => [layoutProject, layoutExtra]);
  assert.deepEqual(
    sandbox.workspaceExcludedFolders({ access: "full" }, { blocked: [layoutProject] }),
    [layoutProject],
    "blocked folders are listed as excluded even when access is not enforced",
  );
  const codexConfig = await runCauseEffect(
    sandbox.codexSandboxConfig(layoutBot, layoutShared, [], undefined, { blocked: [layoutProject] }),
  );
  const codexRoots = codexConfig.sandbox_workspace_write?.writable_roots ?? [];
  assert.ok(codexRoots.includes(realOf(layoutWorktree)), "codex may write its worktree");
  assert.ok(!codexRoots.includes(realOf(layoutShared)), "codex may not write the shared folder");
  assert.ok(!codexRoots.includes(realOf(layoutProject)), "codex may not write the project folder");
  assert.ok(!codexRoots.includes(realOf(layoutExtra)), "codex may not write the channel extra folder");
  sandbox.setChannelFolderSource(() => []);
  step("workspace sandbox: ordinary, scoped, nested and codex write scope");

  // Thread scope in the store: refusals and the round trip after a reopen (AgentThreadStore).
  const { AgentThreadStore } = await import("../../../src/backend/agent-threads/agent-thread-store");
  const scopeRoot = join(root, "thread-scope");
  mkdirSync(scopeRoot, { recursive: true });
  const scopeDb = new BrewBotDatabase(scopeRoot);
  await runCauseEffect(scopeDb.initialize());
  const scopeThreads = new AgentThreadStore(scopeDb);
  const base = { agentId: "bot", origin: "agent" as const, title: "Item", titleSource: "auto" as const };
  const scoped = {
    workspacePath: join(root, "scope-worktrees", "item-1"),
    blockedFolders: [join(root, "scope-project")],
    model: "gpt-5.6-luna",
    effort: "high" as const,
    projectChannelId: "channel-scope",
  };
  assert.throws(() => scopeThreads.create({ ...base, workspacePath: "relative/path" }), /absolute path/);
  assert.throws(
    () =>
      scopeThreads.create({
        ...base,
        workspacePath: join(root, "scope-project", "sub"),
        blockedFolders: [join(root, "scope-project")],
      }),
    /overlap a blocked folder/,
  );
  assert.throws(
    () =>
      scopeThreads.create({
        ...base,
        workspacePath: join(root, "scope-project"),
        blockedFolders: [join(root, "scope-project")],
      }),
    /overlap a blocked folder/,
  );
  assert.throws(
    () =>
      scopeThreads.create({ ...base, workspacePath: tmpdir(), blockedFolders: [join(root, "scope-project", "deep")] }),
    /overlap a blocked folder/,
  );
  const scopedTask = scopeThreads.create({ ...base, title: "Scoped", ...scoped }).taskId;
  const plain = scopeThreads.create({ ...base, origin: "user", title: "Plain", titleSource: "auto" });
  assert.equal(plain.workspacePath, null, "An ordinary thread has no workspace scope.");
  scopeDb.close();
  const reopened = new BrewBotDatabase(scopeRoot);
  await runCauseEffect(reopened.initialize());
  const reloaded = new AgentThreadStore(reopened).task(scopedTask);
  assert.equal(reloaded?.workspacePath, scoped.workspacePath, "The workspace survives a reopen.");
  assert.deepEqual(reloaded?.blockedFolders, scoped.blockedFolders, "The blocked folders survive a reopen.");
  assert.equal(reloaded?.effort, "high", "The effort survives a reopen.");
  assert.equal(reloaded?.projectChannelId, scoped.projectChannelId, "The project channel survives a reopen.");
  reopened.close();
  step("thread scope: refusals and the reopen round trip");

  {
    const { projectTasksAllowed } = await import("@brewbot/contracts/agent-providers");
    assert.equal(projectTasksAllowed("claude"), true, "Claude may run a project task.");
    assert.equal(projectTasksAllowed("codex"), true, "Codex may run a project task.");
    assert.equal(projectTasksAllowed("grok"), false, "A provider without a proven push guard is refused.");
    const remote = join(root, "push-remote.git");
    const work = join(root, "push-work");
    const git = (cwd: string, args: string[], env: NodeJS.ProcessEnv = process.env) =>
      spawnSync("git", ["-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", ...args], {
        cwd,
        env,
        encoding: "utf8",
      });
    assert.equal(git(root, ["init", "--bare", remote]).status, 0, "bare remote");
    assert.equal(git(root, ["init", work]).status, 0, "work copy");
    writeFileSync(join(work, "f.txt"), "one\n");
    git(work, ["add", "-A"]);
    assert.equal(git(work, ["commit", "-m", "One"]).status, 0, "commit");
    git(work, ["remote", "add", "origin", remote]);
    for (const klass of ["claude", "codex"]) {
      const guard = prepareProjectGitGuard(join(root, `hooks-${klass}`), process.env);
      const blocked = git(work, ["push", "origin", `HEAD:refs/heads/blocked-${klass}`], { ...process.env, ...guard });
      assert.notEqual(blocked.status, 0, `${klass}: the guarded push is refused`);
      assert.equal(
        git(remote, ["branch", "--list", `blocked-${klass}`]).stdout.trim(),
        "",
        `${klass}: nothing reached the remote`,
      );
      const open = git(work, ["push", "origin", `HEAD:refs/heads/open-${klass}`]);
      assert.equal(open.status, 0, `${klass}: without the guard the same remote accepts the push (control)`);
    }
    step("project git guard: a real push to a bare remote is refused under the claude and codex guard");
  }

  {
    const gated = await runCauseEffect(
      host.agents.createAgent({
        name: "Gate bot",
        description: "Changes provider while a project task is open.",
        avatarSeed: "project-threads-gate",
        avatarHue: null,
        initialMessage: "Hello.",
        provider: "claude",
        model: CLAUDE_MODEL,
      }),
    );
    await waitFor("the gate bot's first turn", () =>
      host.agents.listQueue(gated.id).deliveries.every((d) => d.status === "completed"),
    );
    const gateWorktree = join(root, "gate-worktree");
    mkdirSync(gateWorktree, { recursive: true });
    const gateTask = await runCauseEffect(
      host.agents.openProjectThread({
        agentId: gated.id,
        itemId: "item-gate",
        projectChannelId: PROJECT_CHANNEL,
        title: "Task item-gate",
        text: "GATE start.",
        workspacePath: gateWorktree,
        blockedFolders: [projectRoot],
        model: CLAUDE_MODEL,
        effort: null,
      }),
    );
    await waitFor("the gate start turn", () => turnTexts().some((t) => t.includes("GATE start.")));
    const projectEnds: Array<{ taskId: string; outcome: string }> = [];
    const stopProjectEnds = host.agents.onProjectTurnEnd((event) =>
      projectEnds.push({ taskId: event.taskId, outcome: event.outcome }),
    );
    const failures: unknown[] = [];
    const onFailure = (failure: unknown) => failures.push(failure);
    host.agents.on("failure", onFailure);
    claudeAsGrok = true;
    await runCauseEffect(
      host.agents.sendProjectThreadMessage({
        agentId: gated.id,
        taskId: gateTask.id,
        itemId: "item-gate",
        text: "GATE after the switch.",
      }),
    );
    await waitFor("the refusal is reported", () =>
      failures.some((f) => JSON.stringify(f).includes('"code":"delivery_start_failed"')) ? true : undefined,
    );
    claudeAsGrok = false;
    host.agents.off("failure", onFailure);
    stopProjectEnds();
    assert.ok(!turnTexts().some((t) => t.includes("GATE after the switch.")), "the turn never reaches the stand-in");
    assert.ok(
      projectEnds.some((e) => e.taskId === gateTask.id && e.outcome === "failed"),
      "the project hears a failed turn end",
    );
    step("a scoped turn on a provider without a push guard is refused before any turn starts");
  }

  report.passed = true;
} catch (error) {
  report.error = error instanceof Error ? (error.stack ?? error.message) : String(error);
  step("failed", { turns: turnTexts().map((text) => text.slice(0, 120)) });
  process.exitCode = 1;
} finally {
  await runCauseEffect(host.agents.stop()).catch(() => {});
  host.database.close();
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, "report.json"), `${JSON.stringify(report, null, 2)}\n`);
  await rm(root, { recursive: true, force: true });
  process.stdout.write(`${report.passed ? "PASS" : "FAIL"} ${join(OUT, "report.json")}\n`);
  if (report.error) process.stdout.write(`${report.error}\n`);
  process.exit(report.passed ? 0 : 1);
}
