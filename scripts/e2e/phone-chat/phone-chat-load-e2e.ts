import { cpSync, existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { AgentSummary, ConversationMessage, ConversationPageAnchor } from "@brewbot/contracts/ipc";
import { createBrewBotLogger } from "@brewbot/logging";
import { Effect } from "effect";
import { chromium } from "playwright-core";
import { BrewBotDatabase } from "../../../src/backend/brewbot-database";
import { ChannelImages } from "../../../src/backend/channels/channel-images";
import { ChannelService } from "../../../src/backend/channels/channel-service";
import { MailboxStore } from "../../../src/backend/mailbox/mailbox-store";
import { createSlpcBoard } from "../../../src/backend/slpc-board/slpc-board";
import { phoneChatData } from "../../../src/main/phone-chat/phone-chat-data";
import { PhoneChatServer } from "../../../src/main/phone-chat/phone-chat-server";

const logger = createBrewBotLogger("phone-chat-load-e2e");
const ROOT = resolve(import.meta.dirname, "../../..");
const OUT = join(ROOT, ".brewbot-build/phone-chat-load-e2e");
const rendererRoot = resolve(
  process.argv.find((value) => value.startsWith("--renderer="))?.split("=")[1] ?? join(ROOT, "out/renderer"),
);
if (!existsSync(join(rendererRoot, "phone-chat.html"))) {
  throw new Error(`${rendererRoot} has no phone-chat.html. Build the renderer first: bun run build.`);
}

const BOT: AgentSummary = {
  id: "load-bot",
  provider: "codex",
  name: "Bot",
  title: "Bot",
  description: "",
  notifications: true,
  model: "gpt-5.6-luna",
  reasoningEffort: "medium",
  threadId: "thread-bot",
  workspacePath: "/tmp/bot",
  preview: "Sample preview",
  updatedAt: new Date().toISOString(),
  avatarSeed: "load-bot",
  avatarHue: null,
  avatarUrl: null,
  hiddenAt: undefined,
};

interface Check {
  id: string;
  name: string;
  pass: boolean;
  detail: string;
}

const checks: Check[] = [];
const record = (id: string, name: string, detail: string, pass: boolean): void => {
  checks.push({ id, name, pass, detail });
  logger.info(`${pass ? "PASS" : "FAIL"} ${id} ${name}: ${detail}`);
};

const message = (
  id: string,
  text: string,
  status: ConversationMessage["status"] = "completed",
): ConversationMessage => ({
  id,
  author: "user",
  text,
  createdAt: new Date(Date.parse("2026-12-28T10:00:00Z")).toISOString(),
  status,
  turnId: "turn",
});

interface HostOptions {
  threads: Record<string, ConversationMessage[]>;
}

function host({ threads }: HostOptions): Parameters<typeof phoneChatData>[1] {
  return {
    channelActor: () => ({ id: "reader", name: "You" }),
    conversationSender: () => undefined,
    signedInMessageSenderIds: () => ["reader"],
    readAgentConversationPage: (agentId: string, anchor: ConversationPageAnchor) => {
      const thread = threads[agentId] ?? [];
      const cursor = anchor.type === "before" ? anchor.cursor : null;
      const start =
        cursor === null
          ? thread.length
          : Math.max(
              0,
              thread.findIndex((item) => item.id === cursor),
            );
      return Effect.succeed({
        agentId,
        threadId: BOT.threadId,
        activeTurnId: null,
        revision: 0,
        messages: thread.slice(0, start),
        references: {},
        pageInfo: { hasOlder: start > 0, olderCursor: start > 0 ? (thread[start - 1]?.id ?? null) : null },
      });
    },
    markAgentConversationRead: () =>
      Effect.succeed({ unreadCount: 0, firstUnreadMessageId: null, throughMessageId: null }),
  };
}

function agents(channels: ChannelService): Parameters<typeof phoneChatData>[0] {
  return {
    channels,
    listAgents: () => [BOT],
    workingAgents: () => [],
    listConversationReads: () => ({}),
    getLocalAttention: () => ({ prompts: [], approvals: [], browserTakeovers: [] }),
    sendMessage: () => Effect.succeed({ messageId: "x", deliveries: [] }),
  };
}

async function main(): Promise<void> {
  await mkdirSync(OUT, { recursive: true });
  const root = mkdtempSync(join(tmpdir(), "phone-chat-load-e2e-"));
  const database = new BrewBotDatabase(root);
  await Effect.runPromise(database.initialize());
  const board = await Effect.runPromise(createSlpcBoard({ database, changed: () => {} }));
  const channels = new ChannelService(
    database,
    new MailboxStore(root, join(root, "shared"), database),
    new ChannelImages(join(root, "images")),
    {
      agents: () => [BOT],
      generate: () => Effect.die(new Error("no model in the e2e run")),
      schedule: () => {},
      interrupt: () => Effect.void,
      busy: () => false,
      changed: () => {},
      error: () => {},
    },
  );
  const threads: Record<string, ConversationMessage[]> = {
    "thread-bot": [message("m1", "Hello from the sample chat"), message("m2", "Here is an answer", "streaming")],
  };
  const data = phoneChatData(agents(channels), host({ threads }), board);

  const folder = mkdtempSync(join(tmpdir(), "phone-chat-load-e2e-server-"));
  cpSync(rendererRoot, folder, { recursive: true });
  const server = new PhoneChatServer({
    path: join(folder, "phone-chat.json"),
    cipher: { encrypt: (value: string) => Buffer.from(value), decrypt: (value: Buffer) => value.toString() },
    rendererRoot: folder,
    data,
    addresses: () => [{ address: "127.0.0.1", network: "local" }],
  });
  try {
    const status = await Effect.runPromise(server.create());
    const link = status.links[0]?.url ?? "http://127.0.0.1:0";
    const origin = new URL(link).origin;
    const token = new URL(link).hash.slice(1);
    const pageUrl = `${origin}/${token ? `#${token}` : ""}`;

    const browser = await chromium.launch({ channel: "chrome" });
    try {
      const measureLoad = async (
        language: string,
      ): Promise<{ bytes: number; requests: number; appUp: boolean; images: string[] }> => {
        const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: language });
        let requests = 0;
        const images: string[] = [];
        context.on("response", (response) => {
          requests += 1;
          if (/\.(webp|png|woff2)$/u.test(response.url())) images.push(response.url().split("/").at(-1) ?? "");
        });
        const page = await context.newPage();
        await page.goto(pageUrl, { waitUntil: "load" });
        await page.waitForTimeout(2_500);
        const bytes = await page.evaluate(() => {
          const total = (entry: PerformanceResourceTiming): number =>
            typeof entry.transferSize === "number" ? entry.transferSize : 0;
          const entries = [...performance.getEntriesByType("resource"), ...performance.getEntriesByType("navigation")];
          return entries
            .filter((entry): entry is PerformanceResourceTiming => "transferSize" in entry)
            .reduce((sum, entry) => sum + total(entry), 0);
        });
        const appUp = await page
          .locator("#root")
          .evaluate((element) => element.childElementCount > 0)
          .catch(() => false);
        await context.close();
        return { bytes, requests, appUp, images };
      };

      const english = await measureLoad("en-US");
      const german = await measureLoad("de-DE");
      const limit = 1_500_000;
      record(
        "R-LOAD-01",
        "first load with gzip stays under 1.5 MB measured through the browser (English)",
        `en ${english.bytes} bytes over ${english.requests} requests (app up: ${english.appUp}), limit ${limit}; images and fonts fetched: ${JSON.stringify(english.images)}`,
        english.bytes <= limit,
      );
      record(
        "R-LOAD-01b",
        "first load with gzip stays under 1.5 MB measured through the browser (German)",
        `de ${german.bytes} bytes over ${german.requests} requests (app up: ${german.appUp}), limit ${limit}; the German load adds the locale catalogs: the translated error-source catalog alone is ~77 KB gzipped and the page does not render translated source errors`,
        german.bytes <= limit,
      );

      const context4 = await browser.newContext({ viewport: { width: 390, height: 844 } });
      const page4 = await context4.newPage();
      await context4.route("**/*.css", () => undefined);
      const started = Date.now();
      await page4.goto(pageUrl, { waitUntil: "domcontentloaded" });
      const loadingVisible = await page4
        .locator("#phone-chat-loading")
        .isVisible()
        .catch(() => false);
      const elapsed = Date.now() - started;
      await page4.waitForTimeout(11_500);
      const slowShown = await page4
        .locator("#phone-chat-slow")
        .isVisible()
        .catch(() => false);
      record(
        "R-LOAD-04",
        "the loading state paints before the app CSS arrives",
        `every CSS request stalled; #phone-chat-loading visible right after domcontentloaded: ${loadingVisible} (${elapsed} ms); the CSS-only slow notice still appeared: ${slowShown}`,
        loadingVisible && elapsed < 10_000,
      );

      const context5 = await browser.newContext({ viewport: { width: 390, height: 844 } });
      const page5 = await context5.newPage();
      await context5.route("**/assets/phoneChat-*.js", (route) => route.abort());
      await page5.goto(pageUrl, { waitUntil: "domcontentloaded" });
      await page5.waitForTimeout(11_500);
      const slowShown5 = await page5
        .locator("#phone-chat-slow")
        .isVisible()
        .catch(() => false);
      const slowText5 = slowShown5 ? await page5.locator("#phone-chat-slow").innerText() : "";
      record(
        "R-LOAD-05",
        "when the main script fails the page still shows what to do",
        `main module script blocked; after 11.5 s #phone-chat-slow visible: ${slowShown5}, text mentions reload: ${slowText5.includes("reload")}`,
        slowShown5 && slowText5.includes("reload"),
      );

      const context6 = await browser.newContext({ viewport: { width: 390, height: 844 } });
      const page6 = await context6.newPage();
      await context6.route("**/*.js", (route) => route.abort());
      await page6.goto(pageUrl, { waitUntil: "domcontentloaded" });
      const loading6 = await page6
        .locator("#phone-chat-loading")
        .isVisible()
        .catch(() => false);
      await page6.waitForTimeout(11_500);
      const slow6 = await page6
        .locator("#phone-chat-slow")
        .isVisible()
        .catch(() => false);
      record(
        "R-LOAD-05b",
        "when every script fails the page still shows the loading state and then the notice",
        `all scripts blocked; #phone-chat-loading visible: ${loading6}, after 11.5 s #phone-chat-slow visible: ${slow6}`,
        loading6 && slow6,
      );

      await context4.close();
      await context5.close();
      await context6.close();
    } finally {
      await browser.close();
    }
  } finally {
    await Effect.runPromise(server.stop());
    await Effect.runPromise(board.close());
    database.close();
  }
}

try {
  await main();
} catch (error) {
  logger.error(String(error));
  process.exitCode = 1;
}
const failed = checks.filter((check) => !check.pass);
mkdirSync(OUT, { recursive: true });
writeFileSync(
  join(OUT, "report.json"),
  `${JSON.stringify({ ok: failed.length === 0 && checks.length > 0, failed: failed.length, checks }, null, 2)}\n`,
);
logger.info(`report ${join(OUT, "report.json")}: ${checks.length - failed.length}/${checks.length} passed`);
if (failed.length > 0) process.exitCode = 1;
