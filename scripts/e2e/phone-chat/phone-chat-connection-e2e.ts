import assert from "node:assert/strict";
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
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
import { AgentLifecycleFailed } from "../../../src/backend/agent-service";
import { BrewBotDatabase } from "../../../src/backend/brewbot-database";
import { ChannelImages } from "../../../src/backend/channels/channel-images";
import { ChannelService } from "../../../src/backend/channels/channel-service";
import { runCauseEffect } from "../../../src/backend/effect-boundary";
import { MailboxStore } from "../../../src/backend/mailbox/mailbox-store";
import { phoneChatData } from "../../../src/main/phone-chat/phone-chat-data";
import { PhoneChatServer } from "../../../src/main/phone-chat/phone-chat-server";

const logger = createBrewBotLogger("phone-chat-connection-e2e");
const ROOT = resolve(import.meta.dirname, "../../..");
const OUT = join(ROOT, ".brewbot-build/phone-chat-connection-e2e");
const rendererRoot = resolve(
  process.argv.find((value) => value.startsWith("--renderer="))?.split("=")[1] ?? join(ROOT, "out/renderer"),
);
if (!existsSync(join(rendererRoot, "phone-chat.html"))) {
  throw new Error(`${rendererRoot} has no phone-chat.html. Build the renderer first: bun run build.`);
}

const CHANNEL = "phone-conn-channel";
const LEAD: AgentSummary = {
  id: "conn-lead",
  provider: "codex",
  name: "Lead",
  title: "Lead",
  description: "",
  notifications: true,
  model: "gpt-5.6-luna",
  reasoningEffort: "medium",
  threadId: "thread-lead",
  workspacePath: "/tmp/lead",
  preview: "Sample preview",
  updatedAt: new Date().toISOString(),
  avatarSeed: "conn-lead",
  avatarHue: null,
  avatarUrl: null,
  hiddenAt: undefined,
};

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
let delayedPages = 0;
let slowOnce = false;
const sendLog: { text: string; messageId: string }[] = [];

let agentsChannels: ChannelService | null = null;
const agents = {
  get channels() {
    if (!agentsChannels) throw new Error("channel service missing");
    return agentsChannels;
  },
  listAgents: () => [LEAD],
  workingAgents: () => [],
  listConversationReads: (): Record<string, ConversationReadState> => {
    const reads: Record<string, ConversationReadState> = {};
    return reads;
  },
  getLocalAttention: () => ({ prompts: [], approvals: [], browserTakeovers: [] }),
  sendMessage: (input: { agentId: string; text: string; clientMessageId?: string }) => {
    sendLog.push({ text: input.text, messageId: input.clientMessageId ?? "" });
    threads[input.agentId] = [
      ...(threads[input.agentId] ?? []),
      message(`sent${(input.clientMessageId ?? "x").slice(0, 8)}`, input.text, {
        author: "user",
        createdAt: new Date().toISOString(),
      }),
    ];
    if (slowOnce)
      return Effect.fail(
        new AgentLifecycleFailed({ operation: "send", cause: new Error("connection lost after receive") }),
      );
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
    let wait = 0;
    if (delayedPages > 0) {
      delayedPages -= 1;
      wait = 1_500;
    }
    return Effect.promise(async () => {
      if (wait) await new Promise((resolveWait) => setTimeout(resolveWait, wait));
      return {
        agentId,
        threadId: "thread-lead",
        activeTurnId: null,
        revision: all.length,
        messages,
        references: {},
        pageInfo: {
          hasOlder: Math.max(0, end - limit) > 0,
          olderCursor: Math.max(0, end - limit) > 0 ? (messages[0]?.id ?? null) : null,
        },
      };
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
  const root = mkdtempSync(join(tmpdir(), "phone-conn-e2e-"));
  const database = new BrewBotDatabase(root);
  await runCauseEffect(database.initialize());
  const channels = new ChannelService(
    database,
    new MailboxStore(root, join(root, "shared"), database),
    new ChannelImages(join(root, "images")),
    {
      agents: () => [LEAD],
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
    members: [{ agentId: LEAD.id }],
    leadAgentId: LEAD.id,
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
  for (const text of ["Sample channel message"]) {
    await Effect.runPromise(
      channels.command(
        {
          type: "send",
          operationId: `seed-${text.slice(0, 6)}`,
          channelId: CHANNEL,
          text,
          recipientAgentId: null,
          replyToMessageId: null,
          attachmentDraftIds: [],
        },
        { id: SIGNED_OUT_CHANNEL_MEMBER_ID, name: "You" },
      ),
    );
  }
  return { channels, database };
}

interface Checks {
  startsAndServes?: boolean;
  afterEnter?: { draft: string; body: string };
  rconn01Prep?: { sentEcho: number; sendLog: { text: string; messageId: string }[] };
  rconn01?: { newerShown: boolean; sentShown: boolean };
  rconn06ResendHere?: { text: string; ids: string[]; sameId: boolean; serverGot: number };
  rconn05SendFailure?: { draftKept: boolean };
  rconn03?: { reconnectedWithin5s: boolean; seconds: number };
  rconn05Back?: { draftKept: boolean };
  rconn02?: { bannerShown: boolean; listRows: number };
  rconn04?: { refreshAfterOnlineSeconds: number | null; refreshAfterPageshowSeconds: number | null };
  rconn06ResendBack?: { ids: string[]; sameId: boolean; serverGot: number };
  rconn07?: { unpairedTitle: boolean; staleShown: boolean; body: string };
  rconn08?: { localStorageKeys: string[]; sessionStorageKeys: string[]; hasChatContent: boolean };
  error?: string;
}

void (async () => {
  const { mkdirSync } = await import("node:fs");
  mkdirSync(OUT, { recursive: true });
  const checks: Checks = {};
  let browser = null;
  let database: Awaited<ReturnType<typeof makeData>>["database"] | null = null;
  try {
    const folder = mkdtempSync(join(tmpdir(), "phone-conn-e2e-"));
    const made = await makeData();
    agentsChannels = made.channels;
    database = made.database;
    const server = new PhoneChatServer({
      path: join(folder, "p.json"),
      cipher: { encrypt: (value: string) => Buffer.from(value), decrypt: (value: Buffer) => value.toString() },
      rendererRoot,
      data: phoneChatData(agents, host, board),
    });
    await runCauseEffect(server.create());
    const status = await Effect.runPromise(server.status());
    assert.equal(status.on, true);
    const full = status.links[0]?.url ?? "";
    const origin = full.split("#")[0];
    assert.ok(origin, "phone chat link missing");
    checks.startsAndServes = origin.startsWith("http://") && !origin.includes("localhost");

    threads = {
      [LEAD.id]: [
        message("m1", "First answer"),
        message("m2", "Second answer"),
        message("m3", "Third answer", { author: "assistant" }),
      ],
    };

    browser = await chromium.launch({ channel: "chrome" });
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    await page.goto(full);

    await page.getByRole("button", { name: /Lead/u }).click();
    await page.getByText("Third answer").waitFor();
    await page.getByRole("textbox").fill("Just sent now");
    await page.evaluate(() => {
      const form = document.querySelector("form.phone-chat-composer");
      if (form instanceof HTMLFormElement) form.requestSubmit();
    });
    await page.getByText("Just sent now").waitFor({ timeout: 10_000 });
    const afterSend = await page
      .locator(".phone-chat-messages")
      .innerText()
      .catch(() => "");
    checks.afterEnter = {
      draft: await page.getByRole("textbox").inputValue(),
      body: afterSend.slice(-200),
    };
    checks.rconn01Prep = { sentEcho: await page.getByText("Just sent now").count(), sendLog: [...sendLog] };
    assert.ok(checks.rconn01Prep.sentEcho > 0, "sent message did not show; cannot test R-CONN-01");

    delayedPages = 3;
    threads[LEAD.id] = [...(threads[LEAD.id] ?? []), message("m9", "Newer bot answer", { author: "assistant" })];
    await page.getByText("Newer bot answer").waitFor({ timeout: 15_000 });
    const sentStillThere = await page.getByText("Just sent now").count();
    checks.rconn01 = { newerShown: true, sentShown: sentStillThere > 0 };
    assert.ok(sentStillThere > 0, "R-CONN-01: newer message wiped the visible ones");

    slowOnce = true;
    await page.getByRole("textbox").fill("Resend in place");
    await page.evaluate(() => {
      const form = document.querySelector("form.phone-chat-composer");
      if (form instanceof HTMLFormElement) form.requestSubmit();
    });
    await page
      .getByText(/was not sent|did not take/u)
      .first()
      .waitFor({ timeout: 20_000 });
    await page.evaluate(() => {
      const form = document.querySelector("form.phone-chat-composer");
      if (form instanceof HTMLFormElement) form.requestSubmit();
    });
    await page.waitForTimeout(1_000);
    const afterHere = sendLog.filter((entry) => entry.text === "Resend in place").map((entry) => entry.messageId);
    checks.rconn06ResendHere = {
      text: "Resend in place",
      ids: afterHere,
      sameId: afterHere.length === 2 && afterHere[0] === afterHere[1],
      serverGot: afterHere.length,
    };
    assert.equal(afterHere.length, 2, "R-CONN-06: resend in place did not happen");
    assert.equal(afterHere[0], afterHere[1], "R-CONN-06: resend in place used a new messageId");
    const draftValue = (await page.getByRole("textbox").inputValue()).trim();
    checks.rconn05SendFailure = { draftKept: draftValue === "Resend in place" };
    assert.equal(draftValue, "Resend in place", "R-CONN-05: draft lost on failed send");

    const t03 = Date.now();
    threads[LEAD.id] = [...(threads[LEAD.id] ?? []), message("m10", "Answer after restart", { author: "assistant" })];
    await runCauseEffect(server.stop());
    await runCauseEffect(server.start());
    const reconnected = await page
      .getByText("Answer after restart")
      .waitFor({ timeout: 5_000 })
      .then(() => true)
      .catch(() => false);
    checks.rconn03 = { reconnectedWithin5s: reconnected, seconds: (Date.now() - t03) / 1_000 };
    assert.ok(reconnected, "R-CONN-03: no reconnect within 5 s");

    await page.getByRole("button", { name: "Back" }).click();
    await page.getByRole("button", { name: /Lead/u }).click();
    await page.waitForTimeout(400);
    const draftBack = (await page.getByRole("textbox").inputValue()).trim();
    checks.rconn05Back = { draftKept: draftBack === "Resend in place" };
    assert.equal(draftBack, "Resend in place", "R-CONN-05: draft lost across screens");

    await context.setOffline(true);
    await page.waitForTimeout(4_500);
    await page.getByRole("button", { name: "Back" }).click();
    await page.waitForTimeout(300);
    const banner = await page.getByText(/Cannot reach your computer/u).count();
    const rows = await page.locator(".phone-chat-row").count();
    checks.rconn02 = { bannerShown: banner > 0, listRows: rows };
    assert.ok(banner > 0, "R-CONN-02: offline banner missing");
    assert.ok(rows > 0, "R-CONN-02: loaded list disappeared");

    await context.setOffline(false);
    const t04 = Date.now();
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    const onlineRefreshed = await page
      .waitForRequest(
        (request) => {
          const url = String(typeof request.url === "function" ? request.url() : request.url);
          return url.includes("/api/") && request.method() === "GET";
        },
        { timeout: 5_000 },
      )
      .then(() => Date.now() - t04)
      .catch(() => null);
    const t04b = Date.now();
    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pageshow")));
    const pageshowRefreshed = await page
      .waitForRequest(
        (request) => {
          const url = String(typeof request.url === "function" ? request.url() : request.url);
          return url.includes("/api/") && request.method() === "GET";
        },
        { timeout: 5_000 },
      )
      .then(() => Date.now() - t04b)
      .catch(() => null);
    checks.rconn04 = {
      refreshAfterOnlineSeconds: onlineRefreshed === null ? null : onlineRefreshed / 1_000,
      refreshAfterPageshowSeconds: pageshowRefreshed === null ? null : pageshowRefreshed / 1_000,
    };
    assert.ok(onlineRefreshed !== null, "R-CONN-04: online event did not refresh within 5 s");
    assert.ok(pageshowRefreshed !== null, "R-CONN-04: pageshow did not refresh within 5 s");

    await page.getByRole("button", { name: /Lead/u }).click();
    await page.waitForTimeout(600);
    const keptDraft = (await page.getByRole("textbox").inputValue()).trim();
    assert.equal(keptDraft, "Resend in place", "R-CONN-06: draft did not survive leaving the chat (after offline)");
    await page.evaluate(() => {
      const form = document.querySelector("form.phone-chat-composer");
      if (form instanceof HTMLFormElement) form.requestSubmit();
    });
    await page.waitForTimeout(1_000);
    const backIds = sendLog.filter((entry) => entry.text === "Resend in place").map((entry) => entry.messageId);
    checks.rconn06ResendBack = {
      ids: backIds,
      sameId: backIds.length === 3 && backIds.every((id) => id === backIds[0]),
      serverGot: backIds.length,
    };
    assert.equal(backIds.length, 3, "R-CONN-06: resend after leaving did not happen");
    assert.equal(
      backIds.every((id) => id === backIds[0]),
      true,
      "R-CONN-06: resend after leaving used new ids",
    );

    const fresh = await context.newPage();
    await fresh.goto(`${origin}#wrong-token-0000`);
    await fresh.waitForTimeout(2_500);
    const unpairedTitle = await fresh.getByText("Connect this phone").count();
    const staleShown = await fresh.getByText("The code you scanned is no longer valid. Scan the new code.").count();
    checks.rconn07 = {
      unpairedTitle: unpairedTitle > 0,
      staleShown: staleShown > 0,
      body: (
        await fresh
          .locator("main")
          .innerText()
          .catch(() => "")
      ).slice(0, 300),
    };
    assert.ok(unpairedTitle > 0, "R-CONN-07: wrong token did not show the connect screen");
    assert.ok(staleShown > 0, "R-CONN-07: stale-code line missing");
    await fresh.close();

    const storage = await page.evaluate(() => ({
      local: Object.fromEntries(Object.entries({ ...localStorage })),
      session: Object.fromEntries(Object.entries({ ...sessionStorage })),
    }));
    const stored = JSON.stringify(storage);
    const hasChatContent = /Sample channel message|First answer|Just sent now|Resend in place/u.test(stored);
    checks.rconn08 = {
      localStorageKeys: Object.keys(storage.local),
      sessionStorageKeys: Object.keys(storage.session),
      hasChatContent,
    };
    assert.equal(hasChatContent, false, "R-CONN-08: chat content in web storage");

    await runCauseEffect(server.stop());
    const report = { ok: true, checks, origin };
    writeFileSync(join(OUT, "report.json"), `${JSON.stringify(report, null, 2)}\n`);
    logger.info(`phone-chat-connection-e2e passed. Report: ${join(OUT, "report.json")}`);
  } catch (error) {
    writeFileSync(
      join(OUT, "report.json"),
      `${JSON.stringify({ ok: false, checks, error: String(error) }, null, 2)}\n`,
    );
    throw error;
  } finally {
    await browser?.close();
    database?.close();
  }
})();
