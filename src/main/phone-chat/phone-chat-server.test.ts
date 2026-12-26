import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { PhoneChatPage } from "@brewbot/contracts/phone-chat";
import { Effect } from "effect";
import { afterEach, beforeEach, expect, test } from "vitest";
import type { PhoneChatData, PhoneChatSend } from "./phone-chat-data";
import { isPrivateAddress, phoneChatAddresses } from "./phone-chat-network";
import { PhoneChatServer } from "./phone-chat-server";

const PAGE: PhoneChatPage = {
  name: "Lead",
  messages: [],
  olderCursor: null,
  readThrough: null,
  working: false,
  waitsForComputer: false,
  members: [],
};
const MESSAGE_ID = "0123456789abcdef0123456789abcdef";

let folder: string;
let server: PhoneChatServer;
let sent: PhoneChatSend[];

function createServer(): PhoneChatServer {
  const data: PhoneChatData = {
    chats: () => [],
    has: ({ kind, id }) => kind === "agent" && id === "lead",
    page: () => Effect.succeed(PAGE),
    read: () => Effect.void,
    send: (input) => Effect.sync(() => sent.push(input)),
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

function request(origin: string, path: string, token: string, body?: PhoneChatSend): Promise<Response> {
  return fetch(`${origin}${path}`, {
    headers: { authorization: `Bearer ${token}` },
    ...(body ? { method: "POST", body: JSON.stringify(body) } : {}),
  });
}

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "phone-chat-"));
  sent = [];
  server = createServer();
});

afterEach(async () => {
  await Effect.runPromise(server.stop());
  await rm(folder, { recursive: true, force: true });
});

test("stays off until a person turns it on", async () => {
  await Effect.runPromise(server.start());
  expect(await Effect.runPromise(server.status())).toEqual({ on: false, links: [] });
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
  expect(await Effect.runPromise(server.status())).toEqual({ on: false, links: [] });
});

test("serves the page and its assets, and no other file", async () => {
  await writeFile(join(folder, "phone-chat.html"), "<title>Phone</title>");
  const { origin } = await turnOn();
  expect(await (await fetch(origin)).text()).toContain("Phone");
  expect((await fetch(`${origin}/phone-chat.json`)).status).toBe(404);
  expect((await fetch(`${origin}/assets/..%2Fphone-chat.json`)).status).toBe(404);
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
      en0: [entry("192.168.1.20")],
      en7: [entry("203.0.113.7")],
      bridge100: [entry("192.168.64.1")],
    }),
  ).toEqual([
    { address: "192.168.1.20", network: "local" },
    { address: "100.101.102.103", network: "tailscale" },
  ]);
  expect(isPrivateAddress("192.168.1.9")).toBe(true);
  expect(isPrivateAddress("203.0.113.7")).toBe(false);
  expect(isPrivateAddress(undefined)).toBe(false);
});
