import { execFileSync } from "node:child_process";
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { hostname, tmpdir } from "node:os";
import { join } from "node:path";
import type { SlpcApproveInput } from "@brewbot/contracts/ipc";
import type { PhoneChatPage } from "@brewbot/contracts/phone-chat";
import { Effect } from "effect";
import { afterEach, beforeEach, expect, test } from "vitest";
import type { PhoneChatData, PhoneChatSend } from "./phone-chat-data";
import type { PhoneChatAddress } from "./phone-chat-network";
import { gatewayAddresses, isPrivateAddress, phoneChatAddresses } from "./phone-chat-network";
import { PhoneChatServer } from "./phone-chat-server";

const PAGE: PhoneChatPage = {
  name: "Lead",
  messages: [],
  olderCursor: null,
  readThrough: null,
  working: false,
  waitsForComputer: false,
  members: [],
  toApprove: null,
};
const MESSAGE_ID = "0123456789abcdef0123456789abcdef";

let folder: string;
let server: PhoneChatServer;
let sent: PhoneChatSend[];
let approved: SlpcApproveInput[];

function createServer(): PhoneChatServer {
  const data: PhoneChatData = {
    chats: () => [],
    has: ({ kind, id }) => id === (kind === "agent" ? "lead" : "team"),
    page: () => Effect.succeed(PAGE),
    read: () => Effect.void,
    send: (input) => Effect.sync(() => sent.push(input)),
    work: () => Effect.succeed([]),
    approve: (input) =>
      Effect.sync(() => {
        approved.push(input);
        return { items: [] };
      }),
  };
  return new PhoneChatServer({
    path: join(folder, "phone-chat.json"),
    cipher: {
      encrypt: (value) => Buffer.from([...value].reverse().join("")),
      decrypt: (value) => [...value.toString()].reverse().join(""),
    },
    rendererRoot: folder,
    data,
    addresses: () => [{ address: "127.0.0.1", network: "local" }],
  });
}

async function turnOn(): Promise<{ origin: string; token: string }> {
  const status = await Effect.runPromise(server.create());
  const url = new URL(status.links[0]?.url ?? "");
  return { origin: url.origin, token: url.hash.slice(1) };
}

function request(origin: string, path: string, token: string, body?: object): Promise<Response> {
  return fetch(`${origin}${path}`, {
    headers: { authorization: `Bearer ${token}` },
    ...(body ? { method: "POST", body: JSON.stringify(body) } : {}),
  });
}

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "phone-chat-"));
  sent = [];
  approved = [];
  server = createServer();
});

afterEach(async () => {
  await Effect.runPromise(server.stop());
  await rm(folder, { recursive: true, force: true });
});

test("stays off until a person turns it on", async () => {
  await Effect.runPromise(server.start());
  expect(await Effect.runPromise(server.status())).toEqual({ on: false, links: [], portMoved: false });
});

test("answers only a phone that has the code", async () => {
  const { origin, token } = await turnOn();
  expect((await fetch(`${origin}/api/chats`)).status).toBe(401);
  expect((await request(origin, "/api/chats", `${token.slice(1)}x`)).status).toBe(401);
  expect((await request(origin, "/api/chats", token)).status).toBe(200);
});

test("sends a message to a known chat and refuses a bad one", async () => {
  const { origin, token } = await turnOn();
  const message: PhoneChatSend = { kind: "agent", id: "lead", text: " Xin chào ", messageId: MESSAGE_ID };
  expect((await request(origin, "/api/messages", token, message)).status).toBe(200);
  expect(sent).toEqual([{ ...message, text: "Xin chào" }]);
  expect((await request(origin, "/api/messages", token, { ...message, text: " " })).status).toBe(400);
  expect((await request(origin, "/api/messages", token, { ...message, id: "hidden" })).status).toBe(404);
  expect((await request(origin, "/api/messages?kind=channel&id=team&before=1;2", token)).status).toBe(400);
  expect(sent).toHaveLength(1);
});

test("shows and approves the work of a known channel only, and only with the code", async () => {
  const { origin, token } = await turnOn();
  const input: SlpcApproveInput = { channelId: "team", items: [{ itemId: 1, updatedAt: "2026-12-26T10:00:00.000Z" }] };
  expect((await request(origin, "/api/work?id=team", token)).status).toBe(200);
  expect((await request(origin, "/api/work?id=lead", token)).status).toBe(404);
  expect((await request(origin, "/api/work", token)).status).toBe(400);
  expect((await request(origin, "/api/work", "wrong", input)).status).toBe(401);
  expect((await request(origin, "/api/work", token, { ...input, channelId: "hidden" })).status).toBe(404);
  expect((await request(origin, "/api/work", token, { ...input, items: [] })).status).toBe(400);
  expect((await request(origin, "/api/work", token, { ...input, actor: "someone" })).status).toBe(400);
  expect(approved).toEqual([]);
  expect((await request(origin, "/api/work", token, input)).status).toBe(200);
  expect(approved).toEqual([input]);
});

test("a new code ends the access of the old one", async () => {
  const first = await turnOn();
  const second = await turnOn();
  expect(second.origin).toBe(first.origin);
  expect((await request(second.origin, "/api/chats", first.token)).status).toBe(401);
  expect((await request(second.origin, "/api/chats", second.token)).status).toBe(200);
});

test("keeps the code after a restart, stores it encrypted, and forgets it when turned off", async () => {
  const { origin, token } = await turnOn();
  expect(await readFile(join(folder, "phone-chat.json"), "utf8")).not.toContain(token);
  await Effect.runPromise(server.stop());
  server = createServer();
  await Effect.runPromise(server.start());
  expect((await request(origin, "/api/chats", token)).status).toBe(200);
  await Effect.runPromise(server.remove());
  await expect(request(origin, "/api/chats", token)).rejects.toThrow();
  await Effect.runPromise(server.start());
  expect(await Effect.runPromise(server.status())).toEqual({ on: false, links: [], portMoved: false });
});

test("serves the page and its assets, and no other file", async () => {
  await writeFile(join(folder, "phone-chat.html"), "<title>Phone</title>");
  const { origin } = await turnOn();
  expect(await (await fetch(origin)).text()).toContain("Phone");
  expect((await fetch(`${origin}/phone-chat.json`)).status).toBe(404);
  expect((await fetch(`${origin}/assets/..%2Fphone-chat.json`)).status).toBe(404);
});

test("compresses large static files, keeps small and API answers plain, and ships the loading state", async () => {
  const big = `<div>${"x".repeat(4_096)}</div>`;
  await writeFile(join(folder, "phone-chat.html"), `<!doctype html><html><body>${big}</body></html>`);
  const script = `console.log(${JSON.stringify("y".repeat(2_048))});`;
  await mkdir(join(folder, "assets"), { recursive: true });
  await writeFile(join(folder, "assets", "phone.js"), script);
  const { origin, token } = await turnOn();
  const gzipped = await fetch(origin, { headers: { "accept-encoding": "gzip" } });
  expect(gzipped.headers.get("content-encoding")).toBe("gzip");
  expect(gzipped.headers.get("vary")).toContain("Accept-Encoding");
  expect(await gzipped.text()).toContain("x".repeat(4_096));
  const plain = await fetch(origin, { headers: { "accept-encoding": "identity" } });
  expect(plain.headers.get("content-encoding")).toBeNull();
  expect(await plain.text()).toContain("x".repeat(4_096));
  const asset = await fetch(`${origin}/assets/phone.js`, { headers: { "accept-encoding": "gzip" } });
  expect(asset.headers.get("content-encoding")).toBe("gzip");
  const api = await fetch(`${origin}/api/chats`, {
    headers: { authorization: `Bearer ${token}`, "accept-encoding": "gzip" },
  });
  expect(api.headers.get("content-encoding")).toBeNull();
});

test("ships the loading state and the reload guidance in the static page", async () => {
  await copyFile(new URL("./../../../src/renderer/phone-chat.html", import.meta.url), join(folder, "phone-chat.html"));
  const { origin } = await turnOn();
  const page = await (await fetch(origin)).text();
  expect(page).toContain('id="phone-chat-loading"');
  expect(page).toContain('role="status"');
  expect(page).toContain("taking longer than usual");
  expect(page).toContain("reload this page");
  expect(page).not.toMatch(/<script(?![^>]*type="module")[^>]*>/u);
});

test("offers home and Tailscale addresses, and refuses a public one", () => {
  const entry = (address: string, internal = false) => ({
    address,
    internal,
    family: "IPv4" as const,
    netmask: "255.255.255.0",
    mac: "00:00:00:00:00:00",
    cidr: null,
  });
  expect(
    phoneChatAddresses({
      lo0: [entry("127.0.0.1", true)],
      utun4: [entry("100.101.102.103")],
      ppp0: [entry("10.9.9.9")],
      ipsec0: [entry("10.8.8.8")],
      tun0: [entry("10.7.7.7")],
      tap0: [entry("10.6.6.6")],
      wg0: [entry("10.5.5.5")],
      "OpenVPN TAP-Windows6": [entry("10.4.4.4")],
      "WireGuard Tunnel": [entry("10.3.3.3")],
      tailscale0: [entry("100.64.15.9")],
      en0: [entry("192.168.1.20")],
      eth0: [entry("192.168.7.20")],
      wlan0: [entry("192.168.8.20")],
      "Wi-Fi": [entry("192.168.9.20")],
      Ethernet: [entry("192.168.10.20")],
      en7: [entry("203.0.113.7")],
      bridge100: [entry("192.168.64.1")],
    }),
  ).toEqual([
    { address: "192.168.1.20", network: "local" },
    { address: "192.168.7.20", network: "local" },
    { address: "192.168.8.20", network: "local" },
    { address: "192.168.9.20", network: "local" },
    { address: "192.168.10.20", network: "local" },
    { address: "100.101.102.103", network: "tailscale" },
    { address: "100.64.15.9", network: "tailscale" },
  ]);
  expect(
    gatewayAddresses({
      utun4: [entry("10.11.12.13")],
      ppp0: [entry("10.9.9.9")],
      "WireGuard Tunnel": [entry("10.3.3.3")],
      tailscale0: [entry("100.64.15.9")],
      en0: [entry("192.168.1.20")],
      ap1: [entry("169.254.8.8")],
      awdl0: [entry("169.254.6.6")],
      bridge100: [entry("192.168.64.1")],
    }),
  ).toEqual([
    { address: "10.11.12.13", network: "local" },
    { address: "10.9.9.9", network: "local" },
    { address: "10.3.3.3", network: "local" },
    { address: "192.168.1.20", network: "local" },
    { address: "100.64.15.9", network: "tailscale" },
  ]);
  expect(isPrivateAddress("192.168.1.9")).toBe(true);
  expect(isPrivateAddress("203.0.113.7")).toBe(false);
  expect(isPrivateAddress(undefined)).toBe(false);
});

test("adds the computer-name code only when a home network address exists", async () => {
  const data: PhoneChatData = {
    chats: () => [],
    has: () => false,
    page: () => Effect.succeed(PAGE),
    read: () => Effect.void,
    send: () => Effect.void,
    work: () => Effect.succeed([]),
    approve: () => Effect.succeed({ items: [] }),
  };
  let current: PhoneChatAddress[] = [];
  const nameServer = new PhoneChatServer({
    path: join(folder, "phone-chat-name.json"),
    cipher: {
      encrypt: (value) => Buffer.from([...value].reverse().join("")),
      decrypt: (value) => [...value.toString()].reverse().join(""),
    },
    rendererRoot: folder,
    data,
    hostName: () => "test-brewbot",
    addresses: () => current,
  });
  try {
    await Effect.runPromise(nameServer.create());
    expect((await Effect.runPromise(nameServer.status())).links).toEqual([]);
    current = [{ address: "100.101.102.103", network: "tailscale" }];
    const tailscaleOnly = (await Effect.runPromise(nameServer.status())).links;
    expect(tailscaleOnly.some((item) => item.network === "name")).toBe(false);
    current = [{ address: "192.168.1.20", network: "local" }];
    const links = (await Effect.runPromise(nameServer.status())).links;
    expect(links.map((item) => item.network)).toEqual(["local", "name"]);
    expect(links[1]?.url).toContain("test-brewbot.local");
  } finally {
    await Effect.runPromise(nameServer.stop());
  }
});

test("names the computer code with the macOS Bonjour name when no host name is given", async () => {
  const expected =
    process.platform === "darwin"
      ? execFileSync("scutil", ["--get", "LocalHostName"], { encoding: "utf8" }).trim().replace(/\..*$/u, "")
      : hostname().replace(/\..*$/u, "");
  const data: PhoneChatData = {
    chats: () => [],
    has: () => false,
    page: () => Effect.succeed(PAGE),
    read: () => Effect.void,
    send: () => Effect.void,
    work: () => Effect.succeed([]),
    approve: () => Effect.succeed({ items: [] }),
  };
  const localServer = new PhoneChatServer({
    path: join(folder, "phone-chat-local-name.json"),
    cipher: {
      encrypt: (value) => Buffer.from([...value].reverse().join("")),
      decrypt: (value) => [...value.toString()].reverse().join(""),
    },
    rendererRoot: folder,
    data,
    addresses: () => [{ address: "192.168.1.20", network: "local" }],
  });
  try {
    await Effect.runPromise(localServer.create());
    const nameLink = (await Effect.runPromise(localServer.status())).links.find((item) => item.network === "name");
    expect(nameLink?.url).toContain(`${expected}.local`);
  } finally {
    await Effect.runPromise(localServer.stop());
  }
});
