import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import { connect } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createDirectInviteUrl, type DirectHost, parseDirectInviteUrl } from "@brewbot/contracts/invite-links";
import { DIRECT_JOIN_ROUTE } from "@brewbot/contracts/team-protocol/direct-join-v1";
import { teamSideRouteCodec } from "@brewbot/contracts/team-protocol/side-routes";
import { Effect } from "effect";
import { afterEach, beforeEach, expect, it } from "vitest";
import { listenLoopback } from "../listen-loopback";
import { DirectGateway } from "./direct-gateway";
import { openDirectTunnel } from "./direct-tunnel";

let folder = "";
let api: Server;
const closers: (() => unknown)[] = [];

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "brewbot-direct-"));
  api = createServer((request, response) => response.end(`hello ${request.url}`));
  apiPort = await listenLoopback(api, () => new Error("no port"));
});
afterEach(async () => {
  for (const close of closers.splice(0)) await close();
  api.closeAllConnections();
  api.close();
  await rm(folder, { recursive: true, force: true });
});

let apiPort = 0;

function gateway(): DirectGateway {
  const created = new DirectGateway({
    path: join(folder, "gateway.json"),
    cipher: {
      encrypt: (value) => Buffer.from(value).reverse(),
      decrypt: (value) => Buffer.from(value).reverse().toString(),
    },
  });
  closers.push(() => Effect.runPromise(created.stop()));
  return created;
}

const loopback = (host: DirectHost): DirectHost => ({ ...host, hosts: ["127.0.0.1"] });

async function tunnel(host: DirectHost) {
  const opened = await openDirectTunnel(host);
  closers.push(opened.close);
  return opened;
}

it("carries requests through the encrypted link and stops with the server", async () => {
  const host = gateway();
  expect(host.used).toBe(false);
  await Effect.runPromise(host.start(apiPort));
  expect(host.used).toBe(true);
  const { url } = await tunnel(loopback(host.host()));

  expect(await (await fetch(`${url}/v1/a`)).text()).toBe("hello /v1/a");
  await Effect.runPromise(host.stop());
  await expect(fetch(`${url}/v1/b`)).rejects.toThrow();
});

it("refuses a server with another certificate", async () => {
  const host = gateway();
  await Effect.runPromise(host.start(apiPort));
  const { url } = await tunnel({ ...loopback(host.host()), certificate: "A".repeat(43) });
  await expect(fetch(url)).rejects.toThrow();
});

it("does not answer a plain request", async () => {
  const host = gateway();
  await Effect.runPromise(host.start(apiPort));
  const answer = await new Promise<string>((resolve) => {
    let text = "";
    const socket = connect(host.host().port, "127.0.0.1", () => socket.write("GET / HTTP/1.1\r\nHost: a\r\n\r\n"));
    socket.on("data", (part) => {
      text += part.toString("latin1");
    });
    socket.on("error", () => undefined);
    socket.on("close", () => resolve(text));
  });
  expect(answer).not.toContain("hello");
});

it("keeps the port and the certificate after a restart, and no readable key on disk", async () => {
  const first = gateway();
  await Effect.runPromise(first.start(apiPort));
  const { port, certificate } = first.host();
  await Effect.runPromise(first.stop());

  const second = gateway();
  await Effect.runPromise(second.start(apiPort));
  expect(second.host()).toMatchObject({ port, certificate });
  expect(await readFile(join(folder, "gateway.json"), "utf8")).not.toContain("PRIVATE KEY");
});

const INVITE = {
  hosts: ["192.168.1.20", "Mac-mini.local", "100.90.1.2"],
  port: 50_123,
  certificate: "c".repeat(43),
  serverId: "0b9a3a52-6c0e-4b7c-9a51-2f5a7e1d9c11",
  fingerprint: "f".repeat(43),
  token: "t".repeat(43),
};

it("reads back its own invitation link and ignores other links", () => {
  const link = createDirectInviteUrl(INVITE);
  expect(link).toMatch(/^brewbot:/u);
  expect(parseDirectInviteUrl(link)).toEqual(INVITE);
  expect(parseDirectInviteUrl(link.replace("brewbot:", "openbot:"))).toEqual(INVITE);
  expect(parseDirectInviteUrl("openbot://join?api=a&server=b&fingerprint=c&invite=d")).toBeNull();
  expect(parseDirectInviteUrl("not a link")).toBeNull();
});

it.each(["8.8.8.8", "100.128.0.1", "192.168.1.999", "example.com", "127.0.0.1", ""])(
  "refuses an invitation to %s",
  (name) => {
    const link = createDirectInviteUrl(INVITE).replace("192.168.1.20", name);
    expect(() => parseDirectInviteUrl(link)).toThrow();
  },
);

it("the join request keeps the name of the person", () => {
  const request = { inviteToken: "token", username: "ada-1", password: "secret", name: "Ada" };
  expect(teamSideRouteCodec(DIRECT_JOIN_ROUTE)?.request(DIRECT_JOIN_ROUTE, request)).toEqual(request);
});
