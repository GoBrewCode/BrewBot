import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  type AgentSummary,
  type ConversationMessage,
  type ConversationPageAnchor,
  type ConversationReadState,
  SIGNED_OUT_CHANNEL_MEMBER_ID,
} from "@brewbot/contracts/ipc";
import { createBrewBotLogger } from "@brewbot/logging";
import { Effect } from "effect";
import { chromium } from "playwright-core";
import { BrewBotDatabase } from "../../../src/backend/brewbot-database";
import { ChannelImages } from "../../../src/backend/channels/channel-images";
import { ChannelService } from "../../../src/backend/channels/channel-service";
import { runCauseEffect } from "../../../src/backend/effect-boundary";
import { MailboxStore } from "../../../src/backend/mailbox/mailbox-store";
import { phoneChatData } from "../../../src/main/phone-chat/phone-chat-data";
import { PhoneChatServer } from "../../../src/main/phone-chat/phone-chat-server";

const logger = createBrewBotLogger("phone-chat-ui-e2e");
const ROOT = resolve(import.meta.dirname, "../../..");
const OUT = join(ROOT, ".brewbot-build/phone-chat-ui-e2e");
const rendererRoot = resolve(
  process.argv.find((value) => value.startsWith("--renderer="))?.split("=")[1] ?? join(ROOT, "out/renderer"),
);
if (!existsSync(join(rendererRoot, "phone-chat.html"))) {
  throw new Error(`${rendererRoot} has no phone-chat.html. Build the renderer first: bun run build.`);
}

const CHANNEL = "phone-ui-channel";
const SON = agent("ui-son", "Son (BE) - Peer");
const LONG = agent("ui-long", "Quanstruct von Longname dePierogi (BE+FE+QC) - Lead Peer");
const EMPTY = agent("ui-empty", "An (Empty) - Peer");
const AGENTS = [SON, LONG, EMPTY];

function agent(id: string, name: string): AgentSummary {
  return {
    id,
    provider: "codex",
    name,
    title: name,
    description: "",
    notifications: true,
    model: "gpt-5.6-luna",
    reasoningEffort: "medium",
    threadId: `thread-${id}`,
    workspacePath: "/tmp",
    preview: "",
    updatedAt: new Date().toISOString(),
    avatarSeed: id,
    avatarHue: null,
    avatarUrl: null,
    hiddenAt: undefined,
  };
}

const message = (id: string, text: string, extra: Partial<ConversationMessage> = {}): ConversationMessage => ({
  id,
  author: "user",
  text,
  createdAt: new Date(Date.parse("2026-12-27T10:00:00Z") + (Number(id.replace(/\D/g, "")) || 0) * 1_000).toISOString(),
  status: "completed",
  turnId: "turn",
  ...extra,
});

let threads: Record<string, ConversationMessage[]> = {};
let channelsService: ChannelService | null = null;
const agents = {
  get channels() {
    if (!channelsService) throw new Error("channel service missing");
    return channelsService;
  },
  listAgents: () => AGENTS,
  workingAgents: () => [],
  listConversationReads: (): Record<string, ConversationReadState> => {
    const reads: Record<string, ConversationReadState> = {};
    return reads;
  },
  getLocalAttention: () => ({ prompts: [], approvals: [], browserTakeovers: [] }),
  sendMessage: (input: { agentId: string; text: string; clientMessageId?: string }) => {
    threads[input.agentId] = [
      ...(threads[input.agentId] ?? []),
      message(`sent${input.clientMessageId?.slice(0, 8) ?? "x"}`, input.text, {
        author: "user",
        createdAt: new Date().toISOString(),
      }),
    ];
    return Effect.succeed({ messageId: input.clientMessageId ?? "", deliveries: [] });
  },
};

const host: Omit<Parameters<typeof phoneChatData>[1], never> = {
  channelActor: () => ({ id: SIGNED_OUT_CHANNEL_MEMBER_ID, name: "You" }),
  conversationSender: () => undefined,
  signedInMessageSenderIds: (): string[] => [],
  readAgentConversationPage: (agentId: string, anchor: ConversationPageAnchor, limit: number) => {
    const all = threads[agentId] ?? [];
    const end =
      anchor.type === "latest"
        ? all.length
        : anchor.type === "before"
          ? Math.max(
              0,
              all.findIndex((entry) => entry.id === anchor.cursor),
            )
          : 0;
    const messages = all.slice(Math.max(0, end - limit), end);
    return Effect.succeed({
      agentId,
      threadId: `thread-${agentId}`,
      activeTurnId: null,
      revision: all.length,
      messages,
      references: {},
      pageInfo: {
        hasOlder: Math.max(0, end - limit) > 0,
        olderCursor: Math.max(0, end - limit) > 0 ? (messages[0]?.id ?? null) : null,
      },
    });
  },
  markAgentConversationRead: () =>
    Effect.succeed({ unreadCount: 0, firstUnreadMessageId: null, throughMessageId: null }),
};

const board = {
  settings: () => Effect.succeed({ enabled: false }),
  items: () => Effect.succeed({ items: [], total: 0, page: 1 }),
  approve: () => Effect.succeed({ items: [] }),
};

async function makeData() {
  const root = mkdtempSync(join(tmpdir(), "phone-ui-e2e-"));
  const database = new BrewBotDatabase(root);
  await runCauseEffect(database.initialize());
  const channels = new ChannelService(
    database,
    new MailboxStore(root, join(root, "shared"), database),
    new ChannelImages(join(root, "images")),
    {
      agents: () => AGENTS,
      generate: () => Effect.die(new Error("no model in tests")),
      schedule: () => {},
      interrupt: () => Effect.void,
      busy: () => false,
      changed: () => {},
      error: () => {},
    },
  );
  const draft = {
    name: "Team",
    title: "Team",
    instructions: "",
    members: AGENTS.map((item) => ({ agentId: item.id })),
    leadAgentId: SON.id,
  };
  await Effect.runPromise(
    channels.command(
      { type: "save", operationId: "create-channel", channelId: CHANNEL, draft },
      {
        id: SIGNED_OUT_CHANNEL_MEMBER_ID,
        name: "You",
      },
    ),
  );
  const yesterday = Date.now() - 24 * 3600 * 1000;
  const stamp = (offset: number) => new Date(Date.now() + offset).toISOString();
  threads = {
    [SON.id]: [
      ...Array.from({ length: 40 }, (_, i) =>
        message(`old${i}`, `Older paragraph ${i + 1}. ${"Long text to make the thread scrollable. ".repeat(6)}`, {
          author: "assistant",
          createdAt: new Date(yesterday - (40 - i) * 60_000).toISOString(),
        }),
      ),
      message("u1", "Good morning. This answer arrived yesterday.", {
        author: "assistant",
        createdAt: new Date(yesterday).toISOString(),
      }),
      message("u2", "Today reply with a table:\n\n| Name | Count |\n| --- | --- |\n| alpha | 1 |\n| beta | 2 |", {
        author: "assistant",
        createdAt: stamp(-60_000),
      }),
      message("u3", "Code:\n\n```js\nconst answer = 42;\nconsole.log(answer);\n```", {
        author: "assistant",
        createdAt: stamp(-30_000),
      }),
    ],
    [LONG.id]: [message("v1", "Long name hello", { author: "assistant", createdAt: stamp(-20_000) })],
    [EMPTY.id]: [],
  };
  return { channels, database };
}

interface Checks {
  startsAndServes?: { origin: string };
  rui01?: { name: boolean; preview: boolean; time: boolean };
  rui02?: { minTouch: number };
  rui03?: { dividerShown: boolean; labels: string[] };
  rui04?: { newestOnOpen: boolean; stayedReading: boolean; jumpShown: boolean; jumpWorks: boolean };
  rui05?: { guidanceShown: boolean };
  rui06?: { grew: boolean; capped: boolean };
  rui08?: { light360: number; light390: number; dark360: number; dark390: number };
  rui09?: { shown: string };
  rui10?: { samples: string[] };
  error?: string;
}

const OPEN_SON = () => page.getByRole("button", { name: /Son \(BE\)/u }).first();
const BACK = () => page.getByRole("button", { name: "Back" });

let page: import("playwright-core").Page;

const overflowAt = async (
  browser: import("playwright-core").Browser,
  full: string,
  width: number,
  scheme: "light" | "dark",
) => {
  const context = await browser.newContext({ viewport: { width, height: 844 }, colorScheme: scheme });
  const probe = await context.newPage();
  await probe.goto(full);
  await probe.getByRole("button", { name: /Son \(BE\)/u }).waitFor({ timeout: 20_000 });
  const list = await probe.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  await probe.getByRole("button", { name: /Son \(BE\)/u }).click();
  await probe
    .getByText("Today reply")
    .waitFor({ timeout: 20_000 })
    .catch(() => {
      throw new Error("chat did not open");
    });
  const chat = await probe.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  await probe.getByRole("button", { name: "Back" }).click();
  await probe.getByRole("button", { name: /Son \(BE\)/u }).waitFor({ timeout: 20_000 });
  await probe.getByRole("button", { name: /Longname/u }).click();
  await probe.getByText("Long name hello").waitFor({ timeout: 20_000 });
  const long = await probe.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  await context.close();
  return Math.max(list, chat, long, 0);
};

void (async () => {
  mkdirSync(OUT, { recursive: true });
  const checks: Checks = {};
  let browser = null;
  let database: Awaited<ReturnType<typeof makeData>>["database"] | null = null;
  let server: PhoneChatServer | null = null;
  try {
    const folder = mkdtempSync(join(tmpdir(), "phone-ui-e2e-"));
    const made = await makeData();
    channelsService = made.channels;
    database = made.database;
    server = new PhoneChatServer({
      path: join(folder, "p.json"),
      cipher: { encrypt: (value: string) => Buffer.from(value), decrypt: (value: Buffer) => value.toString() },
      rendererRoot,
      data: phoneChatData(agents, host, board),
    });
    await runCauseEffect(server.create());
    const status = await Effect.runPromise(server.status());
    const full = status.links[0]?.url ?? "";
    const origin = full.split("#")[0];
    assert.ok(origin);
    checks.startsAndServes = { origin };

    browser = await chromium.launch({ channel: "chrome" });
    checks.rui08 = {
      light360: await overflowAt(browser, full, 360, "light"),
      light390: await overflowAt(browser, full, 390, "light"),
      dark360: await overflowAt(browser, full, 360, "dark"),
      dark390: await overflowAt(browser, full, 390, "dark"),
    };

    const context = await browser.newContext({ viewport: { width: 360, height: 740 } });
    page = await context.newPage();
    await page.goto(full);

    const row = OPEN_SON();
    await row.waitFor({ timeout: 20_000 });
    const rowText = await row.innerText();
    checks.rui01 = {
      name: rowText.includes(SON.name),
      preview: rowText.trim().split("\n").length >= 2 && rowText.length > SON.name.length,
      time: /\d{1,2}:\d{2}/u.test(rowText),
    };

    await page
      .getByRole("button", { name: /Son \(BE\)/u })
      .first()
      .click();
    await page.getByText("Today reply").waitFor({ timeout: 20_000 });
    const day = await page.locator(".phone-chat-day").allTextContents();
    checks.rui03 = { dividerShown: day.length >= 1, labels: day };
    const touch = await page.evaluate(() =>
      [...document.querySelectorAll("button, textarea")]
        .map((element) => ({
          label: element.getAttribute("aria-label") ?? element.textContent?.trim().slice(0, 20) ?? "",
          size: Math.min(element.getBoundingClientRect().width, element.getBoundingClientRect().height),
        }))
        .sort((a, b) => a.size - b.size),
    );
    checks.rui02 = { minTouch: touch[0]?.size ?? 0 };

    const before = await page.locator(".phone-chat-input").evaluate((node) => node.getBoundingClientRect().height);
    await page.locator(".phone-chat-input").fill("line1\nline2\nline3\nline4");
    await page.waitForTimeout(150);
    const grown = await page.locator(".phone-chat-input").evaluate((node) => node.getBoundingClientRect().height);
    await page.locator(".phone-chat-input").fill(Array.from({ length: 30 }, (_, i) => `line ${i + 1}`).join("\n"));
    await page.waitForTimeout(150);
    const capped = await page.locator(".phone-chat-input").evaluate((node) => node.getBoundingClientRect().height);
    checks.rui06 = { grew: grown > before, capped: capped <= 142 };

    const newestVisibleOnOpen = await page
      .getByText("Code:")
      .isVisible()
      .catch(() => false);
    await page.locator(".phone-chat-scroll").evaluate((node) => {
      node.scrollTop = -400;
    });
    threads[SON.id] = [
      ...(threads[SON.id] ?? []),
      message("u4", "Fresh answer while reading", { author: "assistant", createdAt: new Date().toISOString() }),
    ];
    await page.getByText("Fresh answer while reading").waitFor({ timeout: 20_000 });
    const stayed = await page.locator(".phone-chat-scroll").evaluate((node) => node.scrollTop < -40);
    const jump = page.getByRole("button", { name: /latest/iu });
    const jumpShown = await jump.isVisible().catch(() => false);
    let jumpWorks = false;
    if (jumpShown) {
      await jump.click();
      await page.waitForTimeout(400);
      jumpWorks = await page.locator(".phone-chat-scroll").evaluate((node) => Math.abs(node.scrollTop) < 40);
    }
    checks.rui04 = { newestOnOpen: newestVisibleOnOpen, stayedReading: stayed, jumpShown, jumpWorks };

    await BACK().click();
    await page.getByRole("button", { name: /An \(Empty\)/u }).click();
    await page.waitForTimeout(600);
    const guidance = await page
      .locator(".phone-chat-empty")
      .innerText()
      .catch(() => "");
    checks.rui05 = { guidanceShown: guidance.trim().length > 0 };

    await BACK().click();
    const pinButton = page.getByRole("button", { name: /home screen/iu });
    if (await pinButton.isVisible().catch(() => false)) {
      await pinButton.click();
      const pinText = (
        (await page
          .locator(".phone-chat-pin")
          .innerText()
          .catch(() => "")) ?? ""
      ).replace(/\s+/u, " ");
      checks.rui09 = { shown: pinText.slice(0, 160) };
    } else {
      checks.rui09 = { shown: "already installed (standalone)" };
    }

    const body = await page.evaluate(() => document.body.textContent ?? "");
    const rawKeys = (body.match(/phoneChat\.[a-zA-Z.]+/gu) ?? []).slice(0, 5);
    checks.rui10 = { samples: rawKeys };

    const report = { ok: true, checks, origin };
    writeFileSync(join(OUT, "report.json"), `${JSON.stringify(report, null, 2)}\n`);
    logger.info(`phone-chat-ui-e2e passed. Report: ${join(OUT, "report.json")}`);
  } catch (error) {
    writeFileSync(
      join(OUT, "report.json"),
      `${JSON.stringify({ ok: false, checks, error: String(error) }, null, 2)}\n`,
    );
    throw error;
  } finally {
    if (server) await runCauseEffect(server.stop()).catch(() => {});
    await browser?.close();
    database?.close();
  }
})();
