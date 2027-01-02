import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { ConversationMessage, CreateAgentInput } from "@brewbot/contracts/ipc";
import { createBrewBotLogger } from "@brewbot/logging";
import { connectToDevApp, resolveAutomationPort } from "../../../dev/dev-automation/cdp-client";

const logger = createBrewBotLogger("claude-provider-e2e", (line) => process.stderr.write(`${line}\n`), "info");

const usage =
  "Usage: bun scripts/e2e/providers/claude/claude-provider-e2e.ts --port=<dev debugging port> --pid=<app pid> [--agent-name=Claude Check] [--turn]";
const argument = (name: string) => process.argv.find((arg) => arg.startsWith(`--${name}=`))?.slice(`--${name}=`.length);
const port = argument("port");
const pid = argument("pid");
if (!port || !Number.isInteger(Number(port)) || !pid || !Number.isInteger(Number(pid))) {
  process.stderr.write(`${usage}\n`);
  process.exit(2);
}
const agentName = argument("agent-name") ?? "Claude Check";
const runTurn = process.argv.includes("--turn");

const resolved = resolveAutomationPort(port, process.env.BREWBOT_DEV_REMOTE_DEBUGGING_PORT);
const session = await connectToDevApp(resolved.port, logger, { ownerPid: Number(pid) });
const page = session.page;

interface E2eReport {
  picker: {
    providerState: string | null;
    providerOff: boolean | null;
    models: string[];
  };
  created: {
    reused: boolean;
    id: string;
    provider: string;
    model: string;
  } | null;
  persisted: {
    id: string;
    provider: string;
    model: string;
    reasoningEffort: string | null;
  } | null;
  turn: {
    deliveries: string[];
    reply: Pick<ConversationMessage, "author" | "status" | "text"> | null;
    completed: boolean;
  } | null;
}

const result: E2eReport = {
  picker: { providerState: null, providerOff: null, models: [] },
  created: null,
  persisted: null,
  turn: null,
};

const status = await page.evaluate(() => window.brewbot.agent.getStatus());
const claude = (status.providers ?? []).find((provider) => provider.id === "claude");
result.picker = {
  providerState: claude?.state ?? null,
  providerOff: claude?.off ?? null,
  models: await page.evaluate(() =>
    window.brewbot.agent.listModels().then((models) =>
      models
        .filter((model) => model.provider === "claude")
        .slice(0, 5)
        .map((model) => model.id),
    ),
  ),
};

let agentId: string | null = null;
const agents = await page.evaluate(() => window.brewbot.agent.listAgents());
const existing = agents.find((agent) => agent.name === agentName);
if (existing) {
  agentId = existing.id;
  result.created = { reused: true, id: existing.id, provider: existing.provider, model: existing.model };
} else {
  const created = await page.evaluate(async (name) => {
    const draft: CreateAgentInput = {
      name,
      description: "E2E check of the Claude provider",
      avatarSeed: "first-bot",
      avatarHue: null,
      initialMessage: "Reply with exactly: claude agent ready",
      provider: "claude",
      model: "claude-haiku-5-5",
      reasoningEffort: "medium",
    };
    return window.brewbot.agent.createAgent(draft).then((agent) => ({
      id: agent.id,
      provider: agent.provider,
      model: agent.model,
    }));
  }, agentName);
  agentId = created.id;
  result.created = { reused: false, ...created };
}

const after = await page.evaluate(() => window.brewbot.agent.listAgents());
const kept = after.find((agent) => agent.name === agentName);
result.persisted = kept
  ? {
      id: kept.id,
      provider: kept.provider,
      model: kept.model,
      reasoningEffort: kept.reasoningEffort ?? null,
    }
  : null;

if (runTurn && agentId) {
  // A new token on each run, so that a reply from an earlier run cannot pass the check.
  const token = `claude turn ok ${Date.now().toString(36)}`;
  const deliveries = await page.evaluate(
    ({ id, text }) =>
      window.brewbot.agent
        .sendMessage({ agentId: id, text })
        .then((receipt) => receipt.deliveries.map((delivery) => delivery.id)),
    { id: agentId, text: `Reply with exactly: ${token}` },
  );
  let reply: Pick<ConversationMessage, "author" | "status" | "text"> | undefined;
  for (let attempt = 0; attempt < 90 && !reply; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 2000));
    const messages = await page.evaluate(
      (id) =>
        window.brewbot.agent
          .readConversationPage({ agentId: id, limit: 20 })
          .then((conversation) =>
            conversation.messages.map(({ author, status, text }) => ({ author, status, text: text.slice(0, 80) })),
          ),
      agentId,
    );
    reply = messages.find(
      (message) => message.author !== "user" && message.status === "completed" && message.text.includes(token),
    );
  }
  result.turn = { deliveries, reply: reply ?? null, completed: reply !== undefined };
}

await session.browser.close();

const outDir = join(import.meta.dirname, "../../../../.brewbot-build/claude-provider-e2e");
mkdirSync(outDir, { recursive: true });
const outFile = join(outDir, `report-${new Date().toISOString().replaceAll(/[:.]/gu, "-")}.json`);
writeFileSync(outFile, `${JSON.stringify(result, null, 2)}\n`);
process.stdout.write(`${JSON.stringify(result, null, 2)}\nreport: ${outFile}\n`);
