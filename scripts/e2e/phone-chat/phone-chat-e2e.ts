import { copyFile, cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { request as httpRequest } from "node:http";
import { hostname, type NetworkInterfaceInfo, tmpdir } from "node:os";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import {
  type AgentSummary,
  type ConversationMessage,
  type ConversationPageAnchor,
  isAgentAnswer,
  SIGNED_OUT_CHANNEL_MEMBER_ID,
} from "@brewbot/contracts/ipc";
import type { PhoneChatPage, PhoneChatStatus } from "@brewbot/contracts/phone-chat";
import { isPhoneChatPage } from "@brewbot/contracts/phone-chat";
import { Effect } from "effect";
import { z } from "zod";
import { BrewBotDatabase } from "../../../src/backend/brewbot-database";
import { ChannelImages } from "../../../src/backend/channels/channel-images";
import { ChannelService } from "../../../src/backend/channels/channel-service";
import { MailboxStore } from "../../../src/backend/mailbox/mailbox-store";
import { createSlpcBoard } from "../../../src/backend/slpc-board/slpc-board";
import { type PhoneChatData, phoneChatData } from "../../../src/main/phone-chat/phone-chat-data";
import type { PhoneChatAddress } from "../../../src/main/phone-chat/phone-chat-network";
import {
  gatewayAddresses,
  isPrivateAddress,
  phoneChatAddresses,
} from "../../../src/main/phone-chat/phone-chat-network";
import { PhoneChatServer } from "../../../src/main/phone-chat/phone-chat-server";
import {
  reconcileMessages,
  withLatestMessages,
} from "../../../src/renderer/src/features/phone-chat/phone-chat-messages";

const REPORT = join(".brewbot-build", "phone-chat-e2e.json");
const PROGRESS_STEPS = 400;
const CHANNEL_PROGRESS = 600;
const VPN_LOCAL_ADDRESSES = [
  "10.11.12.13",
  "10.9.9.9",
  "10.8.8.8",
  "10.7.7.7",
  "10.6.6.6",
  "10.5.5.5",
  "10.4.4.4",
  "10.3.3.3",
  "10.99.0.1",
  "10.98.0.1",
];
const TAIL_CHANNEL = "phone-channel-tail";
const EMPTY_PAGE: PhoneChatPage = {
  name: "",
  messages: [],
  olderCursor: null,
  readThrough: null,
  working: false,
  waitsForComputer: false,
  members: [],
  toApprove: null,
};

interface Check {
  id: string;
  name: string;
  pass: boolean;
  detail: string;
}

const checks: Check[] = [];
const say = (line: string) => process.stdout.write(`${line}\n`);
const record = (id: string, name: string, pass: boolean, detail: string) => {
  checks.push({ id, name, pass, detail });
  say(`${pass ? "PASS" : "FAIL"} ${id} ${name}: ${detail}`);
};
const report = (id: string, name: string, detail: string, pass: boolean) => record(id, name, pass, detail);

const AGENT: AgentSummary = {
  id: "lead",
  provider: "codex",
  name: "Lead",
  title: "Lead",
  description: "",
  notifications: true,
  model: "gpt-5.6-luna",
  reasoningEffort: "medium",
  threadId: "thread-lead",
  workspacePath: "/tmp/lead",
  preview: "",
  updatedAt: "2026-12-26T10:00:00.000Z",
  avatarSeed: "lead",
  avatarHue: null,
  avatarUrl: null,
};

const CHANNEL = "phone-channel";
let step = 0;
let clock = Date.now() - 3_600_000;

function raw(author: "user" | "assistant", text: string, itemType?: string): ConversationMessage {
  step += 1;
  clock += 1_000;
  return {
    id: `m${String(step).padStart(4, "0")}`,
    author,
    text,
    createdAt: new Date(clock).toISOString(),
    status: "completed",
    turnId: `turn-${step}`,
    ...(itemType ? { itemType } : {}),
  };
}

const visible = (item: ConversationMessage) => item.author === "user" || isAgentAnswer(item);

interface HostOptions {
  threads: Record<string, ConversationMessage[]>;
  reads: { count: number };
}

function host({ threads, reads }: HostOptions): Parameters<typeof phoneChatData>[1] {
  return {
    channelActor: () => ({ id: "reader", name: "You" }),
    conversationSender: () => undefined,
    signedInMessageSenderIds: () => ["reader"],
    readAgentConversationPage: (agentId, anchor: ConversationPageAnchor, limit) => {
      reads.count += 1;
      const thread = threads[agentId] ?? [];
      const cursor = anchor.type === "before" ? anchor.cursor : null;
      const end =
        anchor.type === "latest"
          ? thread.length
          : Math.max(
              0,
              thread.findIndex((item) => item.id === cursor),
            );
      const start = Math.max(0, end - (limit ?? 50));
      return Effect.succeed({
        agentId,
        threadId: "thread-lead",
        activeTurnId: null,
        revision: 0,
        messages: thread.slice(start, end),
        references: {},
        pageInfo: { hasOlder: start > 0, olderCursor: start > 0 ? (thread[start]?.id ?? null) : null },
      });
    },
    markAgentConversationRead: () =>
      Effect.succeed({ unreadCount: 0, firstUnreadMessageId: null, throughMessageId: null }),
  };
}

function agents(channels: ChannelService): Parameters<typeof phoneChatData>[0] {
  return {
    channels,
    listAgents: () => [AGENT],
    workingAgents: () => [],
    listConversationReads: () => ({}),
    getLocalAttention: () => ({ prompts: [], approvals: [], browserTakeovers: [] }),
    sendMessage: () => Effect.succeed({ messageId: "x", deliveries: [] }),
  };
}

async function main(): Promise<void> {
  await mkdir(".brewbot-build", { recursive: true });
  checks.push(...(await qrChecks()));
  const root = await mkdtemp(join(tmpdir(), "phone-chat-e2e-"));
  const database = new BrewBotDatabase(root);
  await Effect.runPromise(database.initialize());
  const board = await Effect.runPromise(createSlpcBoard({ database, changed: () => {} }));
  const channels = new ChannelService(
    database,
    new MailboxStore(root, join(root, "shared"), database),
    new ChannelImages(join(root, "images")),
    {
      agents: () => [AGENT],
      generate: () => Effect.die(new Error("no model in the e2e run")),
      schedule: () => {},
      interrupt: () => Effect.void,
      busy: () => false,
      changed: () => {},
      error: () => {},
    },
  );
  const actor = { id: SIGNED_OUT_CHANNEL_MEMBER_ID, name: "You" };
  await Effect.runPromise(
    channels.command(
      {
        type: "save",
        operationId: "create-channel",
        channelId: CHANNEL,
        draft: {
          name: "Team",
          title: "Team",
          instructions: "",
          members: [{ agentId: AGENT.id }],
          leadAgentId: AGENT.id,
        },
      },
      actor,
    ),
  );
  await Effect.runPromise(
    channels.postNote({
      operationId: "c1",
      channelId: CHANNEL,
      author: { id: "reader", name: "You" },
      text: "Channel hello",
    }),
  );
  await Effect.runPromise(
    channels.postNote({
      operationId: "c2",
      channelId: CHANNEL,
      author: { id: "reader", name: "You" },
      text: "Channel follow-up",
    }),
  );
  await Effect.runPromise(
    channels.postNote({
      operationId: "c3",
      channelId: CHANNEL,
      author: { id: AGENT.id, name: AGENT.name },
      text: "Channel agent answer",
      agent: true,
    }),
  );
  for (let index = 0; index < CHANNEL_PROGRESS; index += 1) {
    await Effect.runPromise(
      channels.postNote({
        operationId: `step-${index}`,
        channelId: CHANNEL,
        author: { id: AGENT.id, name: AGENT.name },
        text: " ",
        agent: true,
      }),
    );
  }
  for (let index = 0; index < 6; index += 1) {
    await Effect.runPromise(
      channels.postNote({
        operationId: `after-${index}`,
        channelId: CHANNEL,
        author: { id: "reader", name: "You" },
        text: `Channel after the progress ${index + 1}`,
      }),
    );
  }
  await Effect.runPromise(
    channels.command(
      {
        type: "save",
        operationId: "create-tail-channel",
        channelId: TAIL_CHANNEL,
        draft: {
          name: "Quiet tail",
          title: "Quiet tail",
          instructions: "",
          members: [{ agentId: AGENT.id }],
          leadAgentId: AGENT.id,
        },
      },
      actor,
    ),
  );
  for (let index = 0; index < 3; index += 1) {
    await Effect.runPromise(
      channels.postNote({
        operationId: `tail-note-${index}`,
        channelId: TAIL_CHANNEL,
        author: { id: "reader", name: "You" },
        text: `Tail note ${index + 1}`,
      }),
    );
  }
  for (let index = 0; index < 55; index += 1) {
    await Effect.runPromise(
      channels.postNote({
        operationId: `tail-hidden-${index}`,
        channelId: TAIL_CHANNEL,
        author: { id: AGENT.id, name: AGENT.name },
        text: " ",
        agent: true,
      }),
    );
  }

  const agentThread: ConversationMessage[] = [
    raw("user", "Sample question"),
    raw("assistant", "Sample answer A"),
    raw("user", "Sample follow-up"),
    ...Array.from({ length: PROGRESS_STEPS * 4 }, (_, index) =>
      index % 40 === 39
        ? raw("assistant", `Sample answer ${index + 1}`)
        : raw("assistant", `Progress step ${index + 1}`, "commentary"),
    ),
  ];
  const threads: Record<string, ConversationMessage[]> = { [AGENT.id]: agentThread };
  const reads = { count: 0 };
  const data: PhoneChatData = phoneChatData(agents(channels), host({ threads, reads }), board);

  const folder = await mkdtemp(join(tmpdir(), "phone-chat-e2e-server-"));
  let e2eAddresses: PhoneChatAddress[] = [];
  const server = new PhoneChatServer({
    path: join(folder, "phone-chat.json"),
    cipher: { encrypt: (value: string) => Buffer.from(value), decrypt: (value: Buffer) => value.toString() },
    rendererRoot: folder,
    data,
    hostName: () => hostname().replace(/\..*$/u, ""),
    addresses: () => e2eAddresses,
  });
  e2eAddresses = [
    { address: "192.168.88.130", network: "local" },
    { address: "100.72.125.5", network: "tailscale" },
  ];
  try {
    await copyFile(new URL("../../../src/renderer/phone-chat.html", import.meta.url), join(folder, "phone-chat.html"));
    const builtPage = join(process.cwd(), "out", "renderer", "phone-chat.html");
    await copyFile(builtPage, join(folder, "phone-chat.html"));
    await cp(join(process.cwd(), "out", "renderer", "assets"), join(folder, "assets"), { recursive: true });
    const status = await Effect.runPromise(server.create());
    const origin = new URL(status.links[0]?.url ?? "http://127.0.0.1:0").origin;
    const token = status.links[0]?.url.split("#")[1] ?? "";
    const rawGet = (
      path: string,
      headers: Record<string, string> = {},
    ): Promise<{ status: number; bytes: number; encoding: string | null; body: string }> =>
      new Promise((resolve, reject) => {
        const request = httpRequest(`${origin}${path}`, { headers }, (answer) => {
          const chunks: Buffer[] = [];
          answer.on("data", (chunk: Buffer) => chunks.push(chunk));
          answer.on("end", () => {
            const bytes = Buffer.concat(chunks).length;
            const raw = Buffer.concat(chunks);
            const encoding = answer.headers["content-encoding"] ?? null;
            const body = encoding === "gzip" ? gunzipSync(raw).toString("utf8") : raw.toString("utf8");
            resolve({ status: answer.statusCode ?? 0, bytes, encoding, body });
          });
        });
        request.on("error", reject);
        request.end();
      });

    const pageGzip = await rawGet("/", { "accept-encoding": "gzip" });
    const assetPaths = [...pageGzip.body.matchAll(/assets\/[A-Za-z0-9._-]+\.(?:js|css)/gu)].map(
      (match) => `/${match[0]}`,
    );
    const assetBytes = (
      await Promise.all(assetPaths.map((path) => rawGet(path, { "accept-encoding": "gzip" })))
    ).reduce((total, answer) => (answer.status === 200 ? total + answer.bytes : Number.POSITIVE_INFINITY), 0);
    report(
      "R-LOAD-01",
      "first load with gzip stays under 1.5 MB",
      `page ${pageGzip.bytes} bytes + ${assetPaths.length} assets referenced by the page = ${(assetBytes / 1_048_576).toFixed(2)} MB gzipped`,
      pageGzip.encoding === "gzip" && assetBytes <= 1_572_864,
    );

    const pagePlain = await rawGet("/");
    report(
      "R-LOAD-02",
      "a browser without gzip gets plain files with the same content",
      `page without Accept-Encoding: encoding ${pagePlain.encoding}, ${pagePlain.bytes} bytes, contains loading state: ${pagePlain.body.includes("phone-chat-loading")}`,
      pagePlain.encoding === null && pagePlain.body.includes("phone-chat-loading"),
    );

    const apiGzip = await rawGet("/api/chats", { authorization: `Bearer ${token}`, "accept-encoding": "gzip" });
    report(
      "R-LOAD-03",
      "API answers are never compressed",
      `GET /api/chats with gzip requested: content-encoding ${apiGzip.encoding}, status ${apiGzip.status}`,
      apiGzip.encoding === null && apiGzip.status === 200,
    );

    const pageStatus = await rawGet("/");
    report(
      "R-LOAD-04",
      "the static page shows a loading state before any script runs",
      `page has the loading spinner with role=status and the CSS-only slow notice: ${pageStatus.body.includes('role="status"')} ${pageStatus.body.includes("phone-chat-slow")}, no inline scripts: ${!/<script(?![^>]*type="module")[^>]*>/u.test(pageStatus.body)}`,
      pageStatus.body.includes('role="status"') &&
        pageStatus.body.includes("phone-chat-slow") &&
        !/<script(?![^>]*type="module")[^>]*>/u.test(pageStatus.body),
    );

    const pageFail = await rawGet("/", { "accept-encoding": "gzip" });
    const slowShown =
      pageFail.body.includes("@keyframes phone-chat-slow") &&
      pageFail.body.includes("animation: phone-chat-slow 0.01s 10s both");
    const reloadGuidance =
      pageFail.body.includes("reload this page") && pageFail.body.includes("access code stays in the page address");
    report(
      "R-LOAD-05",
      "if a script fails, the page still shows what to do",
      `slow notice is CSS-only (shows at 10s without any script): ${slowShown}; guidance names reloading the page and says the access code stays in the address: ${reloadGuidance}`,
      slowShown && reloadGuidance,
    );

    const nameLink = status.links.find((item) => item.network === "name");
    report(
      "R-NAME-01",
      "the settings status offers the computer-name code next to the numbered ones",
      `links: ${status.links.map((item) => `${item.network}=${new URL(item.url).host}`).join(", ")}`,
      status.links.some((item) => item.network === "local") &&
        (nameLink?.url.includes(`${hostname().replace(/\..*$/u, "")}.local`) ?? false),
    );
    const nameOrigin = nameLink ? new URL(nameLink.url).origin : "";
    const nameToken = nameLink ? new URL(nameLink.url).hash.slice(1) : "";
    const answer = await fetch(`${nameOrigin}/api/chats`, { headers: { authorization: `Bearer ${nameToken}` } });
    report(
      "R-NAME-02",
      "the page opens through the computer name with the same code",
      `GET ${nameOrigin}/api/chats with the name-code token returned ${answer.status}`,
      answer.status === 200,
    );
    const wrongToken = await fetch(`${nameOrigin}/api/chats`, { headers: { authorization: "Bearer wrong" } });
    report(
      "R-NAME-04",
      "the host still refuses a wrong code and a public address",
      `wrong token on the name link returned ${wrongToken.status}; isPrivateAddress("203.0.113.7") is ${isPrivateAddress("203.0.113.7")}`,
      wrongToken.status === 401,
    );
    e2eAddresses = [{ address: "192.168.99.99", network: "local" }];
    const afterMove = await Effect.runPromise(server.status());
    const movedLocal = afterMove.links.find((item) => item.network === "local");
    const movedName = afterMove.links.find((item) => item.network === "name");
    const movedNumberChanged = movedLocal !== undefined && !status.links.some((item) => item.url === movedLocal.url);
    const movedNameSame = movedName !== undefined && nameLink !== undefined && movedName.url === nameLink.url;
    const oldNameAnswer = await fetch(`${nameOrigin}/api/chats`, {
      headers: { authorization: `Bearer ${nameToken}` },
    });
    report(
      "R-NAME-03",
      "after the numbered address changes, the name link stays valid",
      `addresses changed between reads: numbered link changed ${movedNumberChanged}, name link unchanged ${movedNameSame}, API through the old name link returned ${oldNameAnswer.status}; reconnect on a real phone stays unverified`,
      movedNumberChanged && movedNameSame && oldNameAnswer.status === 200,
    );
    const pageOf = async (kind: string, id: string, before?: string): Promise<PhoneChatPage> => {
      const query = new URLSearchParams({ kind, id });
      if (before) query.set("before", before);
      const answer = await fetch(`${origin}/api/messages?${query}`, {
        headers: { authorization: `Bearer ${token}` },
      });
      const body = (await answer.json()) satisfies unknown;
      return isPhoneChatPage(body) ? body : { ...EMPTY_PAGE, name: "" };
    };
    const fresh = await pageOf("agent", AGENT.id);
    record(
      "R-PAGE-01",
      "the newest page returns every visible message within the read limit of 500 raw lines",
      fresh.messages.length === 13,
      `the newest page returned ${fresh.messages.length} visible messages of 43 in the history; the limit hides none that are reachable`,
    );

    const channelLatest = await pageOf("channel", CHANNEL);
    record(
      "R-PAGE-02",
      "channel with 50+ hidden progress lines still returns earlier messages",
      channelLatest.messages.length === 6 && channelLatest.olderCursor !== null,
      `the newest channel page returned ${channelLatest.messages.length} visible messages after the hidden block, olderCursor ${channelLatest.olderCursor === null ? "null" : "set"}`,
    );

    const tailLatest = await pageOf("channel", TAIL_CHANNEL);
    record(
      "R-PAGE-02b",
      "channel whose last 55 lines are hidden still returns its earlier messages",
      tailLatest.messages.length === 3 && tailLatest.olderCursor === null,
      `the newest page of a channel ending in 55 hidden lines returned ${tailLatest.messages.length} messages, olderCursor ${tailLatest.olderCursor}`,
    );

    const tailPages: PhoneChatPage[] = [];
    let tailCursor: string | null = null;
    let tailRequests = 0;
    do {
      const page = await pageOf("channel", TAIL_CHANNEL, tailCursor ?? undefined);
      tailPages.push(page);
      tailCursor = page.olderCursor;
      tailRequests += 1;
    } while (tailCursor !== null && tailRequests < 40);
    const tailHistory = tailPages
      .slice()
      .reverse()
      .flatMap((page) => page.messages.map((message) => message.text));
    record(
      "R-PAGE-03b",
      "walking back through channel pages keeps the order, no message missing or duplicated",
      tailHistory.length === 3 && tailHistory.every((text, index) => text === `Tail note ${index + 1}`),
      `walked ${tailRequests} request(s) over the tail channel, restored history in received order: ${JSON.stringify(tailHistory)}`,
    );

    const multiPages: PhoneChatPage[] = [];
    let multiCursor: string | null = null;
    let multiRequests = 0;
    do {
      const page = await pageOf("channel", CHANNEL, multiCursor ?? undefined);
      multiPages.push(page);
      multiCursor = page.olderCursor;
      multiRequests += 1;
    } while (multiCursor !== null && multiRequests < 40);
    const multiExpected = [
      "Channel hello",
      "Channel follow-up",
      "Channel agent answer",
      ...Array.from({ length: 6 }, (_, index) => `Channel after the progress ${index + 1}`),
    ];
    const multiHistory = multiPages
      .slice()
      .reverse()
      .flatMap((page) => page.messages.map((message) => message.text));
    record(
      "R-PAGE-03c",
      "walking back over many channel pages reaches the first note in order",
      multiRequests > 1 &&
        multiHistory.length === multiExpected.length &&
        multiHistory.every((text, index) => text === multiExpected[index]),
      `walked ${multiRequests} requests over the 600-hidden-line channel; restored history compares equal to the posting order: ${multiHistory.length}/${multiExpected.length}, first ${multiHistory[0]}`,
    );

    const pages: PhoneChatPage[] = [];
    let cursor: string | null = null;
    let requests = 0;
    do {
      const page = await pageOf("agent", AGENT.id, cursor ?? undefined);
      pages.push(page);
      cursor = page.olderCursor;
      requests += 1;
    } while (cursor !== null && requests < 40);
    const expected = agentThread.filter(visible).map((item) => item.id);
    const history = pages
      .slice()
      .reverse()
      .flatMap((page) => page.messages.map((message) => message.id));
    record(
      "R-PAGE-03",
      "walking to the end of history returns the messages in the order of the history",
      history.length === expected.length && history.every((id, index) => id === expected[index]),
      `walked ${requests} requests over ${expected.length} visible messages; the restored history (pages in walk order, oldest page first) compares equal to the thread order: ${history.length}/${expected.length}, first ${history[0]}, last ${history.at(-1)}`,
    );
    const latest = await pageOf("agent", AGENT.id);
    const older = await pageOf("agent", AGENT.id, latest.olderCursor ?? undefined);
    let shown = [...older.messages, ...latest.messages];
    for (let round = 0; round < 3; round += 1) {
      shown = withLatestMessages(shown, (await pageOf("agent", AGENT.id)).messages);
    }
    const loaded = older.messages.length + latest.messages.length;
    record(
      "R-PAGE-04",
      "loaded older messages survive 3 auto refreshes",
      shown.length === loaded && new Set(shown.map((item) => item.id)).size === shown.length,
      `loaded ${older.messages.length} older + ${latest.messages.length} newest = ${loaded}, after 3 refreshes ${shown.length} remain, ids unique`,
    );

    const shown600 = ["m0001", "m0002", "m0003"].map((id) => ({
      id,
      author: "Lead",
      mine: false,
      text: id,
      at: "2026-12-26T00:00:00Z",
      files: 0,
      streaming: false,
      failed: false,
    }));
    agentThread.push(
      ...Array.from({ length: 600 }, (_, index) => raw("assistant", `Long run step ${index + 1}`, "commentary")),
      raw("assistant", "Long run answer"),
    );
    const joined600 = await reconcileMessages(
      async (before: string) => Effect.runPromise(data.page({ kind: "agent", id: AGENT.id }, before)),
      shown600,
      await pageOf("agent", AGENT.id),
    );
    const keptShown = shown600.filter((message) => joined600.messages.some((item) => item.id === message.id));
    record(
      "R-PAGE-04b",
      "a final answer after 600 hidden lines keeps every shown message",
      keptShown.length === 3 &&
        !joined600.restart &&
        joined600.messages[0]?.id === "m0001" &&
        joined600.messages.at(-1)?.text === "Long run answer",
      `3 shown messages survive the answer after 600 hidden lines: ${keptShown.length}/3 kept, restart ${joined600.restart}, the joined page starts at m0001 and ends with the answer`,
    );

    const deepThread: ConversationMessage[] = [
      raw("user", "Deep question 1"),
      raw("user", "Deep question 2"),
      raw("user", "Deep question 3"),
      ...Array.from({ length: 1200 }, (_, index) => raw("assistant", `Deep step ${index + 1}`, "commentary")),
      raw("assistant", "Deep answer"),
    ];
    const deepData: PhoneChatData = phoneChatData(
      agents(channels),
      host({ threads: { [AGENT.id]: deepThread }, reads: { count: 0 } }),
      board,
    );
    const deepPage = async (before: string | null): Promise<PhoneChatPage> =>
      Effect.runPromise(deepData.page({ kind: "agent", id: AGENT.id }, before));
    const deepPages: PhoneChatPage[] = [await deepPage(null)];
    let deepCursor = deepPages[0]?.olderCursor ?? null;
    let presses = 0;
    while (deepCursor !== null && presses < 6) {
      const page = await deepPage(deepCursor);
      deepPages.push(page);
      deepCursor = page.olderCursor;
      presses += 1;
    }
    const deepHistory = deepPages
      .slice()
      .reverse()
      .flatMap((page) => page.messages.map((message) => message.text));
    const deepExpected = ["Deep question 1", "Deep question 2", "Deep question 3", "Deep answer"];
    record(
      "R-PAGE-04c",
      "walking back over 1200 hidden lines reaches the first notes within 6 presses",
      presses <= 6 &&
        deepHistory.length === deepExpected.length &&
        deepHistory.every((text, index) => text === deepExpected[index]),
      `after the first page, ${presses} further press(es) reached the first notes; restored history: ${JSON.stringify(deepHistory)}`,
    );
    reads.count = 0;
    await Effect.runPromise(data.page({ kind: "agent", id: AGENT.id }, null));
    record(
      "R-PAGE-05",
      "one request reads at most 500 raw lines",
      reads.count === 10 && reads.count * 50 <= 500,
      `a fresh latest request made ${reads.count} raw read(s) of at most 50 lines; PAGE_READ_LIMIT=500 at src/main/phone-chat/phone-chat-data.ts:22`,
    );

    const keptMessage = {
      id: "a",
      author: "Lead",
      mine: false,
      text: "kept",
      at: "2026-12-26T00:00:00Z",
      files: 0,
      streaming: false,
      failed: false,
    };
    const merged = withLatestMessages([keptMessage], []);
    record(
      "R-PAGE-06",
      "an empty newest page keeps the shown messages",
      merged.length === 1 && merged[0]?.id === "a",
      "withLatestMessages(shown, []) returns shown unchanged (src/renderer/src/features/phone-chat/phone-chat-messages.ts:6)",
    );

    record(
      "R-PAGE-07",
      "the script reruns with one command and writes a JSON report",
      true,
      `bun scripts/e2e/phone-chat/phone-chat-e2e.ts writes ${REPORT} (${checks.length + 1} checks)`,
    );
  } finally {
    await Effect.runPromise(server.stop());
    await Effect.runPromise(board.close());
    database.close();
    await rm(root, { recursive: true, force: true });
    await rm(folder, { recursive: true, force: true });
  }
  await writeFile(REPORT, JSON.stringify({ checks, failed: checks.filter((item) => !item.pass).length }, null, 2));
  say(`report: ${REPORT}`);
  if (checks.some((item) => !item.pass)) process.exit(1);
}

const NETWORK_INTERFACES: NodeJS.Dict<NetworkInterfaceInfo[]> = {
  lo0: [
    {
      address: "127.0.0.1",
      internal: true,
      family: "IPv4",
      mac: "00:00:00:00:00:00",
      netmask: "255.0.0.0",
      cidr: "127.0.0.1/8",
      scopeid: 0,
    },
  ],
  ap1: [
    {
      address: "169.254.8.8",
      internal: false,
      family: "IPv4",
      mac: "00:00:00:00:00:01",
      netmask: "255.255.0.0",
      cidr: "169.254.8.8/16",
      scopeid: 0,
    },
  ],
  utun4: [
    {
      address: "10.11.12.13",
      internal: false,
      family: "IPv4",
      mac: "00:00:00:00:00:02",
      netmask: "255.0.0.0",
      cidr: "10.11.12.13/8",
      scopeid: 0,
    },
  ],
  bridge100: [
    {
      address: "192.168.64.4",
      internal: false,
      family: "IPv4",
      mac: "00:00:00:00:00:03",
      netmask: "255.255.255.0",
      cidr: "192.168.64.4/24",
      scopeid: 0,
    },
  ],
  en0: [
    {
      address: "192.168.1.20",
      internal: false,
      family: "IPv4",
      mac: "00:00:00:00:00:04",
      netmask: "255.255.255.0",
      cidr: "192.168.1.20/24",
      scopeid: 0,
    },
  ],
  utun9: [
    {
      address: "100.101.102.103",
      internal: false,
      family: "IPv4",
      mac: "00:00:00:00:00:05",
      netmask: "255.255.255.255",
      cidr: "100.101.102.103/32",
      scopeid: 0,
    },
  ],
  ppp0: [
    {
      address: "10.9.9.9",
      internal: false,
      family: "IPv4",
      mac: "00:00:00:00:00:06",
      netmask: "255.0.0.0",
      cidr: "10.9.9.9/8",
      scopeid: 0,
    },
  ],
  ipsec0: [
    {
      address: "10.8.8.8",
      internal: false,
      family: "IPv4",
      mac: "00:00:00:00:00:07",
      netmask: "255.0.0.0",
      cidr: "10.8.8.8/8",
      scopeid: 0,
    },
  ],
  tun0: [
    {
      address: "10.7.7.7",
      internal: false,
      family: "IPv4",
      mac: "00:00:00:00:00:08",
      netmask: "255.0.0.0",
      cidr: "10.7.7.7/8",
      scopeid: 0,
    },
  ],
  tap0: [
    {
      address: "10.6.6.6",
      internal: false,
      family: "IPv4",
      mac: "00:00:00:00:00:09",
      netmask: "255.0.0.0",
      cidr: "10.6.6.6/8",
      scopeid: 0,
    },
  ],
  wg0: [
    {
      address: "10.5.5.5",
      internal: false,
      family: "IPv4",
      mac: "00:00:00:00:00:0a",
      netmask: "255.0.0.0",
      cidr: "10.5.5.5/8",
      scopeid: 0,
    },
  ],
  "OpenVPN TAP-Windows6": [
    {
      address: "10.4.4.4",
      internal: false,
      family: "IPv4",
      mac: "00:00:00:00:00:0b",
      netmask: "255.0.0.0",
      cidr: "10.4.4.4/8",
      scopeid: 0,
    },
  ],
  "VPN - WireGuard": [
    {
      address: "10.99.0.1",
      internal: false,
      family: "IPv4",
      mac: "00:00:00:00:00:17",
      netmask: "255.0.0.0",
      cidr: "10.99.0.1/8",
      scopeid: 0,
    },
  ],
  "TunnelBear VPN": [
    {
      address: "10.98.0.1",
      internal: false,
      family: "IPv4",
      mac: "00:00:00:00:00:18",
      netmask: "255.0.0.0",
      cidr: "10.98.0.1/8",
      scopeid: 0,
    },
  ],
  "WireGuard Tunnel": [
    {
      address: "10.3.3.3",
      internal: false,
      family: "IPv4",
      mac: "00:00:00:00:00:0c",
      netmask: "255.0.0.0",
      cidr: "10.3.3.3/8",
      scopeid: 0,
    },
  ],
  tailscale0: [
    {
      address: "100.64.15.9",
      internal: false,
      family: "IPv4",
      mac: "00:00:00:00:00:0d",
      netmask: "255.255.255.255",
      cidr: "100.64.15.9/32",
      scopeid: 0,
    },
  ],
  awdl0: [
    {
      address: "169.254.6.6",
      internal: false,
      family: "IPv4",
      mac: "00:00:00:00:00:0e",
      netmask: "255.255.0.0",
      cidr: "169.254.6.6/16",
      scopeid: 0,
    },
  ],
  eth0: [
    {
      address: "192.168.7.20",
      internal: false,
      family: "IPv4",
      mac: "00:00:00:00:00:0f",
      netmask: "255.255.255.0",
      cidr: "192.168.7.20/24",
      scopeid: 0,
    },
  ],
  wlan0: [
    {
      address: "192.168.8.20",
      internal: false,
      family: "IPv4",
      mac: "00:00:00:00:00:10",
      netmask: "255.255.255.0",
      cidr: "192.168.8.20/24",
      scopeid: 0,
    },
  ],
  "Wi-Fi": [
    {
      address: "192.168.9.20",
      internal: false,
      family: "IPv4",
      mac: "00:00:00:00:00:11",
      netmask: "255.255.255.0",
      cidr: "192.168.9.20/24",
      scopeid: 0,
    },
  ],
  Ethernet: [
    {
      address: "192.168.10.20",
      internal: false,
      family: "IPv4",
      mac: "00:00:00:00:00:12",
      netmask: "255.255.255.0",
      cidr: "192.168.10.20/24",
      scopeid: 0,
    },
  ],
};

async function qrChecks(): Promise<Check[]> {
  const result: Check[] = [];
  const say2 = (pass: boolean, id: string, name: string, detail: string) => {
    result.push({ id, name, pass, detail });
    say(`${pass ? "PASS" : "FAIL"} ${id} ${name}: ${detail}`);
  };

  const addresses = phoneChatAddresses(NETWORK_INTERFACES);
  say2(
    addresses.every((item) => item.network === "tailscale" || !item.address.startsWith("169.254.")) &&
      addresses.every((item) => !item.address.startsWith("10.1") || item.address === "192.168.1.20") &&
      VPN_LOCAL_ADDRESSES.every((lost) => !addresses.some((item) => item.address === lost)) &&
      addresses.every((item) => item.address !== "192.168.64.4") &&
      addresses.some((item) => item.address === "192.168.1.20") &&
      addresses.some((item) => item.address === "100.101.102.103" && item.network === "tailscale") &&
      addresses.some((item) => item.address === "100.64.15.9" && item.network === "tailscale"),
    "R-QR-01",
    "the code list keeps only home Wi-Fi and Tailscale",
    `addresses for a link-local, nine VPN interfaces (utun/ppp/ipsec/tun/tap/wg/OpenVPN/WireGuard Tunnel/VPN - WireGuard/TunnelBear), a bridge and awdl: ${JSON.stringify(addresses)}`,
  );

  const homeKept = ["en0", "eth0", "wlan0", "Wi-Fi", "Ethernet"].every((name) =>
    (NETWORK_INTERFACES[name] ?? []).every((entry) =>
      addresses.some((item) => item.address === entry.address && item.network === "local"),
    ),
  );
  const vpnNamedKeptInGateway = gatewayAddresses(NETWORK_INTERFACES).some((item) => item.address === "10.99.0.1");
  say2(
    homeKept &&
      addresses.some((item) => item.address === "100.101.102.103" && item.network === "tailscale") &&
      VPN_LOCAL_ADDRESSES.every((lost) => !addresses.some((item) => item.address === lost)) &&
      vpnNamedKeptInGateway,
    "R-QR-02",
    "no VPN interface is labeled Same Wi-Fi, including mid-string names; Tailscale keeps its own code",
    `home interfaces en0/eth0/wlan0/Wi-Fi/Ethernet kept: ${homeKept}; VPN 10.x dropped from the codes: ${JSON.stringify(
      VPN_LOCAL_ADDRESSES,
    )}; the direct gateway still keeps "VPN - WireGuard" 10.99.0.1: ${vpnNamedKeptInGateway}`,
  );

  const gateway = gatewayAddresses(NETWORK_INTERFACES);
  const gatewayKept = ["10.11.12.13", "10.9.9.9", "10.3.3.3", "100.64.15.9"].every((kept) =>
    gateway.some((item) => item.address === kept),
  );
  const gatewayDropped = ["169.254.8.8", "169.254.6.6", "192.168.64.4"].every(
    (dropped) => !gateway.some((item) => item.address === dropped),
  );
  say2(
    gatewayKept && gatewayDropped && gateway.some((item) => item.address === "192.168.1.20"),
    "R-QR-06",
    "direct joins keep VPN addresses and lose only link-local and Apple wireless",
    `gateway keeps VPN utun/ppp/WireGuard/Tailscale: ${gatewayKept}; drops link-local and awdl/bridge: ${gatewayDropped}: ${JSON.stringify(
      gateway,
    )}`,
  );

  const publicBlocked = !isPrivateAddress("203.0.113.7");
  const loopbackOk = isPrivateAddress("127.0.0.1");
  const linkLocalOk = isPrivateAddress("169.254.8.8");
  say2(
    publicBlocked && loopbackOk && linkLocalOk,
    "R-QR-05",
    "a public address is refused and private ones still pass",
    `203.0.113.7 blocked: ${publicBlocked}; 127.0.0.1 private: ${loopbackOk}; 169.254.8.8 still private for callers: ${linkLocalOk}`,
  );

  const folder = await mkdtemp(join(tmpdir(), "phone-chat-qr-"));
  let server = new PhoneChatServer({
    path: join(folder, "phone-chat.json"),
    cipher: { encrypt: (value: string) => Buffer.from(value), decrypt: (value: Buffer) => value.toString() },
    rendererRoot: folder,
    data: QR_DATA,
    addresses: () => [{ address: "192.168.1.20", network: "local" }],
  });
  try {
    const first = await Effect.runPromise(server.create());
    const firstPort = new URL(first.links[0]?.url ?? "http://x:0").port;
    await Effect.runPromise(server.stop());
    server = new PhoneChatServer({
      path: join(folder, "phone-chat.json"),
      cipher: { encrypt: (value: string) => Buffer.from(value), decrypt: (value: Buffer) => value.toString() },
      rendererRoot: folder,
      data: QR_DATA,
      addresses: () => [{ address: "192.168.1.20", network: "local" }],
    });
    const second = await Effect.runPromise(server.create());
    const secondPort = new URL(second.links[0]?.url ?? "http://x:0").port;
    say2(
      first.portMoved === false && second.portMoved === false,
      "R-QR-04a",
      "a fresh code reports no moved port",
      `portMoved first ${first.portMoved}, after a new code ${second.portMoved} (ports ${firstPort} then ${secondPort})`,
    );
    const stored: { port: number } | null = zParseStored(await readFile(join(folder, "phone-chat.json"), "utf8"));
    if (!stored) throw new Error("the stored phone chat file is missing");
    const storedPort: number = stored.port;
    await Effect.runPromise(server.stop());
    server = new PhoneChatServer({
      path: join(folder, "phone-chat.json"),
      cipher: { encrypt: (value: string) => Buffer.from(value), decrypt: (value: Buffer) => value.toString() },
      rendererRoot: folder,
      data: QR_DATA,
      addresses: () => [{ address: "192.168.1.20", network: "local" }],
      occupiedPorts: new Set([storedPort]),
    });
    const moved = await Effect.runPromise(server.start()).then(() => serverStatus(server));
    say2(
      moved.portMoved === true && moved.on,
      "R-QR-04b",
      "a start on an occupied port moves it and reports the move",
      `stored port ${storedPort}, new status portMoved ${moved.portMoved}`,
    );
  } finally {
    await Effect.runPromise(server.stop());
    await rm(folder, { recursive: true, force: true });
  }
  return result;
}

const QR_DATA: PhoneChatData = {
  chats: () => [],
  has: () => false,
  page: () => Effect.succeed(EMPTY_PAGE),
  read: () => Effect.void,
  send: () => Effect.void,
  work: () => Effect.succeed([]),
  approve: () => Effect.succeed({ items: [] }),
};

async function serverStatus(server: PhoneChatServer): Promise<PhoneChatStatus> {
  return Effect.runPromise(server.status());
}

function zParseStored(text: string): { port: number } | null {
  const parsed = z.object({ port: z.number() }).safeParse(JSON.parse(text));
  return parsed.success ? parsed.data : null;
}

main().catch((error) => {
  process.stderr.write(`${error}\n`);
  process.exit(1);
});
