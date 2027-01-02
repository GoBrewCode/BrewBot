import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AGENT_PROVIDERS, type RespondToApprovalInput } from "@brewbot/contracts/ipc";
import { sourceText } from "@brewbot/i18n/source";
import { Effect } from "effect";
import type { z } from "zod";
import type { androidPhoneToolSchema } from "../../../src/backend/agent/android-phone";
import type { AgentBrowserHost } from "../../../src/backend/agent/turn-lifecycle";
import { completeLines } from "../../fixtures/complete-lines";

const root = await mkdtemp(join(tmpdir(), "brewbot-android-phone-"));
const userData = join(root, "user-data");
const home = join(root, "home");
const fakeCodex = join(root, "codex");
const fakeLog = join(root, "codex.jsonl");
const sdk = join(root, "sdk", "platform-tools");
const adbLog = join(root, "adb.log");

process.env.HOME = home;
process.env.CODEX_HOME = join(home, ".codex");
process.env.BREWBOT_CODEX_PATH = fakeCodex;
process.env.ANDROID_HOME = join(root, "sdk");
mkdirSync(home, { recursive: true });
mkdirSync(sdk, { recursive: true });

const { AgentService } = await import("../../../src/backend/agent-service");
const { createAndroidPhone } = await import("../../../src/backend/agent/android-phone");
const { AgentStore } = await import("../../../src/backend/agent-store");
const { runCauseEffect } = await import("../../../src/backend/effect-boundary");
const { MailboxStore } = await import("../../../src/backend/mailbox/mailbox-store");
const { BrewBotDatabase } = await import("../../../src/backend/brewbot-database");

type PhoneCall = z.input<typeof androidPhoneToolSchema>;

const PERSON = { id: "local", name: "Alex" };
const PHONE = "Pixel 7";

const FAKE_ADB = `#!/bin/sh
echo "$*" >> ${JSON.stringify(adbLog)}
case "$*" in
  "devices -l") printf 'List of devices attached\\nPHONE1 device model:Pixel_7\\n' ;;
  *screencap*) printf 'PNG' ;;
  *uiautomator*) printf '<node text="Pay now" content-desc="" resource-id="" clickable="true" password="false" bounds="[0,0][100,100]" />' ;;
  *list*) printf 'package:com.example.app\\n' ;;
esac
`;

const FAKE_CODEX = `#!/usr/bin/env node
const { appendFileSync } = require("node:fs");
if (process.argv.includes("--version")) {
  process.stdout.write("codex-cli 0.160.1\\n");
  process.exit(0);
}
const LOG = ${JSON.stringify(fakeLog)};
const config = { config: { mcp_servers: {} }, layers: [{ name: { type: "user", file: "/fake/.codex/config.toml", profile: null }, version: "1", config: { mcp_servers: {} } }] };
let buffer = "";
let threads = 0;
let turns = 0;
const waiting = new Map();
process.stdout.on("error", (error) => {
  if (error.code === "EPIPE") process.exit(0);
  throw error;
});
const log = (entry) => appendFileSync(LOG, JSON.stringify(entry) + "\\n");
const write = (message) => process.stdout.write(JSON.stringify(message) + "\\n");
const finish = (threadId, turnId) => {
  const item = { type: "agentMessage", id: "message-" + turnId, text: "Done.", phase: "final_answer" };
  write({ method: "item/completed", params: { threadId, turnId, item } });
  write({ method: "turn/completed", params: { threadId, turn: { id: turnId, status: "completed" } } });
};
const callNext = (turn) => {
  const args = turn.calls.shift();
  if (!args) return finish(turn.threadId, turn.turnId);
  const id = "tool-" + turn.turnId + "-" + (++turn.count);
  waiting.set(id, turn);
  write({
    id,
    method: "item/tool/call",
    params: {
      threadId: turn.threadId,
      turnId: turn.turnId,
      callId: "call-" + id,
      namespace: "openbot",
      tool: "tool_call",
      arguments: { name: "openbot.android_phone", arguments: args },
    },
  });
};
const answer = (message) => {
  const params = message.params || {};
  switch (message.method) {
    case "initialize": return write({ id: message.id, result: {} });
    case "account/read": return write({ id: message.id, result: { account: { type: "chatgpt", email: "codex@example.com" } } });
    case "account/rateLimits/read": return write({ id: message.id, result: { rateLimits: { limitId: "codex", primary: null, secondary: null }, rateLimitsByLimitId: null } });
    case "model/list": return write({ id: message.id, result: { data: [{ model: "gpt-6-luna", displayName: "GPT-6 Luna" }] } });
    case "plugin/list": return write({ id: message.id, result: { marketplaces: [] } });
    case "config/read": return write({ id: message.id, result: config });
    case "config/batchWrite": return write({ id: message.id, result: {} });
    case "thread/start": return write({ id: message.id, result: { thread: { id: "thread-" + (++threads), turns: [] } } });
    case "thread/resume": return write({ id: message.id, result: { thread: { id: params.threadId, turns: [] } } });
    case "thread/unsubscribe": return write({ id: message.id, result: { status: "Unsubscribed" } });
    case "thread/turns/list":
    case "thread/items/list": return write({ id: message.id, result: { data: [], nextCursor: null } });
    case "thread/read": return write({ id: message.id, result: { thread: { id: params.threadId, turns: [] } } });
    case "turn/start": {
      const turnId = "turn-" + (++turns);
      const text = (params.input || []).map((item) => item.text || "").join("\\n");
      write({ id: message.id, result: { turn: { id: turnId, status: "inProgress", items: [] } } });
      write({ method: "turn/started", params: { threadId: params.threadId, turn: { id: turnId } } });
      const match = text.match(/<<CALLS([\\s\\S]*?)CALLS>>/);
      if (!match) return setTimeout(() => finish(params.threadId, turnId), 20);
      return callNext({ threadId: params.threadId, turnId, calls: JSON.parse(match[1]), count: 0 });
    }
    case "turn/interrupt": {
      write({ id: message.id, result: {} });
      return write({ method: "turn/completed", params: { threadId: params.threadId, turn: { id: params.turnId, status: "interrupted" } } });
    }
    default:
      return write({ id: message.id, error: { code: -32601, message: "Method not found: " + message.method } });
  }
};
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => {
  buffer += chunk;
  let newline = buffer.indexOf("\\n");
  while (newline >= 0) {
    const line = buffer.slice(0, newline);
    buffer = buffer.slice(newline + 1);
    if (line) {
      const message = JSON.parse(line);
      if (message.method && message.id !== undefined) answer(message);
      else if (!message.method && waiting.has(message.id)) {
        const turn = waiting.get(message.id);
        waiting.delete(message.id);
        log({ turnId: turn.turnId, result: message.result ?? null, error: message.error ?? null });
        callNext(turn);
      }
    }
    newline = buffer.indexOf("\\n");
  }
});
`;

interface ToolLog {
  turnId: string;
  result: { success: boolean; contentItems: { type: string; text?: string }[] } | null;
}

const unused = () => Effect.die(new Error("Not used by this check."));
const browser: AgentBrowserHost = {
  listTabs: () => [],
  toolCanUseTab: () => false,
  beginTakeover: unused,
  endTakeover: () => {},
  resolveUploadTarget: unused,
  handleDynamicTool: unused,
  userControlTabFor: () => null,
  awaitUserControlRelease: unused,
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

async function waitFor<T>(label: string, read: () => T | null | undefined | false, timeoutMs = 20_000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = read();
    if (value) return value;
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${label}.`);
    await new Promise((done) => setTimeout(done, 25));
  }
}

const lines = (path: string) => (existsSync(path) ? completeLines(readFileSync(path, "utf8")).filter(Boolean) : []);
const toolLogs = (): ToolLog[] => lines(fakeLog).map((line) => JSON.parse(line));
const phoneCommands = () => lines(adbLog).filter((line) => line !== "devices -l");

writeFileSync(fakeCodex, FAKE_CODEX, { mode: 0o755 });
writeFileSync(join(sdk, "adb"), FAKE_ADB, { mode: 0o755 });
const database = new BrewBotDatabase(userData);
const store = new AgentStore(userData, home, database);
await runCauseEffect(store.initialize());
const agents = new AgentService({
  store,
  mailbox: new MailboxStore(userData, store.sharedRoot, store.database),
  browser,
  preferredProvider: "codex",
  offProviders: AGENT_PROVIDERS.filter((provider) => provider !== "codex"),
  timezone: () => "UTC",
  androidPhone: createAndroidPhone(() => ({
    dataUrl: "data:image/jpeg;base64,AA==",
    width: 50,
    height: 100,
    sourceWidth: 1000,
    sourceHeight: 2000,
  })),
  approvalAutomation: {
    autoApproves: () => true,
    set: () => Effect.succeed({ defaultAutoApprove: true, autoApproveOverrides: {} }),
  },
});

const asked: string[] = [];
let decide: (reason: string) => RespondToApprovalInput["decision"] = () => "accept";
agents.on("event", (event) => {
  if (event.type !== "approval") return;
  const reason = event.approval.reason ?? "";
  asked.push(reason);
  void runCauseEffect(
    agents.respondToApproval({ requestId: event.approval.requestId, decision: decide(reason) }, { owner: true }),
  );
});

async function turn(agentId: string, calls: PhoneCall[]) {
  const before = toolLogs().length;
  const commands = phoneCommands().length;
  asked.length = 0;
  await runCauseEffect(agents.sendMessage({ agentId, text: `<<CALLS${JSON.stringify(calls)}CALLS>>` }, PERSON));
  await waitFor("the tool results", () => toolLogs().length === before + calls.length);
  await waitFor("the turn to end", () =>
    agents
      .listQueue(agentId)
      .deliveries.every((delivery) => !["queued", "starting", "running"].includes(delivery.status)),
  );
  return {
    ok: toolLogs()
      .slice(before)
      .map((entry) => entry.result?.success === true),
    commands: phoneCommands().slice(commands),
    asked: [...asked],
  };
}

try {
  await runCauseEffect(agents.initialize());
  const agent = await runCauseEffect(
    agents.createAgentProfile({ name: "Tester", description: "Tester", avatarSeed: "tester", avatarHue: null }),
  );
  const control = sourceText("status.agent.androidPhoneControl", { name: PHONE });
  const pay = sourceText("status.agent.androidPhoneTap", { name: PHONE, button: "Pay now" });

  decide = () => "decline";
  const refused = await turn(agent.id, [{ action: "devices" }, { action: "screen" }]);
  assert.deepEqual(refused, { ok: [true, false], commands: [], asked: [control] });

  decide = (reason) => (reason === pay ? "decline" : "accept");
  const allowed = await turn(agent.id, [
    { action: "screen" },
    { action: "tap", x: 25, y: 50 },
    { action: "tap", x: 2, y: 2 },
    { action: "list_apps" },
  ]);
  assert.deepEqual(allowed.ok, [true, true, false, true]);
  assert.deepEqual(allowed.asked, [control, pay], "one question for the turn and one for the payment");
  assert.ok(allowed.commands.includes("-s PHONE1 shell input tap 500 1000"));
  assert.ok(!allowed.commands.some((command) => command.includes("input tap 40 40")));

  const nextTurn = await turn(agent.id, [{ action: "list_apps" }]);
  assert.deepEqual(nextTurn.asked, [control], "the next turn asks again");

  await runCauseEffect(agents.updateAgent({ agentId: agent.id, computerUse: false }));
  const off = await turn(agent.id, [{ action: "screen" }]);
  assert.deepEqual(off, { ok: [false], commands: [], asked: [] });
  process.stdout.write("PASS android-phone-e2e\n");
} finally {
  await runCauseEffect(agents.stop()).catch(() => undefined);
  database.close();
  await rm(root, { recursive: true, force: true });
}
