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

const logger = createBrewBotLogger("phone-chat-tags-e2e");
const ROOT = resolve(import.meta.dirname, "../../..");
const OUT = join(ROOT, ".brewbot-build/phone-chat-tags-e2e");
const rendererRoot = resolve(
  process.argv.find((value) => value.startsWith("--renderer="))?.split("=")[1] ?? join(ROOT, "out/renderer"),
);
if (!existsSync(join(rendererRoot, "phone-chat.html")))
  throw new Error(`${rendererRoot} has no phone-chat.html. Build renderer first: bun run build.`);

const CHANNEL = "phone-tags-channel";
const SON = agent("tags-son", "Son (BE) - Peer");
const VY = agent("tags-vy", "Vy (FE) - Peer");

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

const message = (id: string, text: string): ConversationMessage => ({
  id,
  author: "assistant",
  text,
  createdAt: new Date().toISOString(),
  status: "completed",
  turnId: "turn",
});

let threads: Record<string, ConversationMessage[]> = {};
let channelsService: ChannelService | null = null;
let database: BrewBotDatabase | null = null;

const agentSends: { agentId: string; text: string }[] = [];

const agents = {
  get channels() {
    if (!channelsService) throw new Error("channel service missing");
    return channelsService;
  },
  listAgents: () => [SON, VY],
  workingAgents: () => [],
  listConversationReads: (): Record<string, ConversationReadState> => {
    const reads: Record<string, ConversationReadState> = {};
    return reads;
  },
  getLocalAttention: () => ({ prompts: [], approvals: [], browserTakeovers: [] }),
  sendMessage: (input: { agentId: string; text: string }) => {
    agentSends.push({ agentId: input.agentId, text: input.text });
    threads[input.agentId] = [...(threads[input.agentId] ?? []), message(`sent${agentSends.length}`, input.text)];
    return Effect.succeed({ messageId: `sent${agentSends.length}`, deliveries: [] });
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
  const root = mkdtempSync(join(tmpdir(), "phone-tags-e2e-"));
  const made = new BrewBotDatabase(root);
  await runCauseEffect(made.initialize());
  const channels = new ChannelService(
    made,
    new MailboxStore(root, join(root, "shared"), made),
    new ChannelImages(join(root, "images")),
    {
      agents: () => [SON, VY],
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
    members: [{ agentId: SON.id }, { agentId: VY.id }],
    leadAgentId: SON.id,
  };
  await Effect.runPromise(
    channels.command(
      { type: "save", operationId: "create-channel", channelId: CHANNEL, draft },
      { id: SIGNED_OUT_CHANNEL_MEMBER_ID, name: "You" },
    ),
  );
  threads = {
    [SON.id]: [message("c1", "Here is a sample.\n\n```js\nconst answer = 42;\nconsole.log(answer);\n```\n\nDone.")],
    [VY.id]: [message("t1", "| Name | Count |\n| --- | --- |\n| alpha | 1 |\n| beta | 2 |")],
  };
  return { channels, database: made };
}

interface Checks {
  startsAndServes?: { origin: string };
  rtag01?: { draft: string };
  rtag01b?: { drafts: string[] };
  rtag02?: { draft: string };
  rtag03?: { ownerAgentId: string | null; expected: string; routedTo: string[] };
  rcopy01?: { copied: string[]; match: boolean };
  rcopy02?: { markdown: string; csv: string; match: boolean };
  rcopy03?: { toastShown: boolean };
  rcopy04?: { writeCalls: string[]; fallbackRuns: number; match: boolean };
  error?: string;
}

interface E2eWindow {
  __copied: string[];
  __exec: number;
  __writes: string[];
}

declare global {
  interface Window {
    __e2e: E2eWindow;
  }
}

void (async () => {
  mkdirSync(OUT, { recursive: true });
  const checks: Checks = {};
  let browser: Awaited<ReturnType<typeof chromium.launch>> | null = null;
  try {
    const folder = mkdtempSync(join(tmpdir(), "phone-tags-e2e-"));
    const made = await makeData();
    channelsService = made.channels;
    database = made.database;
    const server = new PhoneChatServer({
      path: join(folder, "p.json"),
      cipher: { encrypt: (value: string) => Buffer.from(value), decrypt: (value: Buffer) => value.toString() },
      rendererRoot,
      data: phoneChatData(agents satisfies Parameters<typeof phoneChatData>[0], host, board),
    });
    await runCauseEffect(server.create());
    const status = await Effect.runPromise(server.status());
    assert.equal(status.on, true);
    const full = status.links[0]?.url ?? "";
    const origin = full.split("#")[0];
    assert.ok(origin, "phone chat link missing");
    checks.startsAndServes = { origin };

    browser = await chromium.launch({ channel: "chrome", headless: false });
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await context.addInitScript(() => {
      const state = window.__e2e ?? { __copied: [], __exec: 0, __writes: [] };
      window.__e2e = state;
      document.addEventListener(
        "copy",
        (event) => {
          event.clipboardData?.setData("text/plain", "brewbot-phone-e2e-sentinel");
          event.preventDefault();
        },
        true,
      );
      const original = document.execCommand.bind(document);
      document.execCommand = (command: string, showUI?: boolean, value?: string) => {
        if (command === "copy") {
          state.__copied.push(document.getSelection()?.toString() ?? "");
          state.__exec += 1;
        }
        return original(command, showUI, value);
      };
    });
    const e2e = () => page.evaluate(() => window.__e2e);

    const page = await context.newPage();
    await page.goto(full);

    await page.getByRole("button", { name: /Team/u }).click();
    const sonButton = page.getByRole("button", { name: "@Son (BE) - Peer" });
    const vyButton = page.getByRole("button", { name: "@Vy (FE) - Peer" });
    const input = page.getByRole("textbox");
    await sonButton.waitFor();
    await sonButton.click();
    await vyButton.click();
    const rtag01 = await input.inputValue();
    checks.rtag01 = { draft: rtag01 };
    assert.equal(rtag01, "@Vy (FE) - Peer ");

    const drafts: string[] = [];
    for (const typed of ["@Son (BE) - Peer", "@Son (BE) - Peer, ping", "@son (be) - peer ping"]) {
      await input.fill(typed);
      await vyButton.click();
      drafts.push(await input.inputValue());
    }
    checks.rtag01b = { drafts };
    assert.deepEqual(drafts, ["@Vy (FE) - Peer ", "@Vy (FE) - Peer ping", "@Vy (FE) - Peer ping"]);

    await input.fill("");
    await vyButton.click();
    await input.fill(`${await input.inputValue()}ping`);
    const rtag02 = await input.inputValue();
    checks.rtag02 = { draft: rtag02 };
    assert.equal(rtag02, "@Vy (FE) - Peer ping");

    const before = channelsService.store.tasks(CHANNEL).map((task) => task.id);
    await page.getByRole("button", { name: "Send" }).click();
    await page.waitForFunction(() => {
      const area = document.querySelector<HTMLTextAreaElement>(".phone-chat-input");
      return area !== null && area.value === "";
    });
    const created = channelsService.store.tasks(CHANNEL).filter((task) => !before.includes(task.id));
    const routed = channelsService.namedAgents(CHANNEL, rtag02.trim());
    const owner = created[0]?.ownerAgentId ?? null;
    checks.rtag03 = { ownerAgentId: owner, expected: VY.id, routedTo: routed };
    assert.equal(owner, VY.id);
    assert.deepEqual(routed, [VY.id]);

    await page.getByRole("button", { name: /Back/u }).click();
    await page.getByText("Son (BE) - Peer", { exact: true }).click();
    await page.getByText("Here is a sample.").waitFor();
    await page.getByRole("button", { name: /Copy code/u }).click();
    await page.waitForTimeout(400);
    const copied = await e2e();
    checks.rcopy01 = { copied: copied.__copied, match: copied.__copied[0]?.includes("const answer = 42;") ?? false };
    assert.ok(checks.rcopy01.match, "code content not captured from the fallback copy");
    assert.equal(copied.__exec, 1);

    await page.getByRole("button", { name: /Back/u }).click();
    await page.getByText("Vy (FE) - Peer", { exact: true }).click();
    await page.getByText("alpha").waitFor();
    await page.getByRole("button", { name: /Copy as Markdown/u }).click();
    await page.waitForTimeout(300);
    await page.getByRole("button", { name: /Copy as CSV/u }).click();
    await page.waitForTimeout(300);
    const table = await e2e();
    const markdown = table.__copied.at(-2) ?? "";
    const csv = table.__copied.at(-1) ?? "";
    checks.rcopy02 = { markdown, csv, match: markdown.includes("| Name | Count |") && csv.includes("alpha,1") };
    assert.ok(checks.rcopy02.match, "table content not captured from the fallback copy");

    const blocked = await context.newPage();
    await blocked.addInitScript(() => {
      Object.defineProperty(navigator, "clipboard", { get: () => undefined });
      document.execCommand = () => false;
    });
    await blocked.goto(origin);
    await blocked
      .getByRole("button", { name: /Son \(BE\) - Peer/u })
      .first()
      .click();
    await blocked.getByText("Here is a sample.").waitFor();
    await blocked.getByRole("button", { name: /Copy code/u }).click();
    await blocked.waitForTimeout(800);
    const bodyText = await blocked.evaluate(() => document.body.textContent ?? "");
    const toastShown = /could not copy/iu.test(bodyText);
    checks.rcopy03 = { toastShown };
    assert.ok(toastShown, "no failure toast shown");

    const secureUrl = new URL(full);
    secureUrl.hostname = "127.0.0.1";
    const secure = await context.newPage();
    await secure.addInitScript(() => {
      const state = window.__e2e ?? { __copied: [], __exec: 0, __writes: [] };
      window.__e2e = state;
      navigator.clipboard.writeText = (text: string) => {
        state.__writes.push(text);
        return Promise.resolve();
      };
      document.execCommand = () => {
        state.__exec += 1;
        return false;
      };
    });
    await secure.goto(secureUrl.toString());
    await secure
      .getByRole("button", { name: /Son \(BE\) - Peer/u })
      .first()
      .click();
    await secure.getByText("Here is a sample.").waitFor();
    await secure.getByRole("button", { name: /Copy code/u }).click();
    await secure.waitForTimeout(400);
    const secureState = await secure.evaluate(() => window.__e2e);
    checks.rcopy04 = {
      writeCalls: secureState.__writes,
      fallbackRuns: secureState.__exec,
      match: secureState.__writes[0]?.includes("const answer = 42;") ?? false,
    };
    assert.ok(checks.rcopy04.match, "clipboard API content wrong");
    assert.equal(secureState.__exec, 0, "fallback ran although the Clipboard API was available");
    await secure.close();
    await blocked.close();

    const report = { ok: true, checks, origin };
    writeFileSync(join(OUT, "report.json"), `${JSON.stringify(report, null, 2)}\n`);
    logger.info(`phone-chat-tags-e2e passed. Report: ${join(OUT, "report.json")}`);
    await runCauseEffect(server.stop());
    logger.info("phone chat server stopped");
  } catch (error) {
    writeFileSync(
      join(OUT, "report.json"),
      `${JSON.stringify({ ok: false, checks, error: String(error) }, null, 2)}\n`,
    );
    logger.error(`phone-chat-tags-e2e failed: ${String(error)}`);
    process.exitCode = 1;
  } finally {
    await browser?.close();
    database?.close();
  }
})();
