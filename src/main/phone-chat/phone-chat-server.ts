import { execFileSync } from "node:child_process";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { readFile, rm } from "node:fs/promises";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { hostname, networkInterfaces } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { INPUT_LIMITS } from "@brewbot/contracts/input-limits";
import { isDirectHostName } from "@brewbot/contracts/invite-links";
import { isSlpcApproveInput, type SlpcApproveInput } from "@brewbot/contracts/ipc";
import {
  isPhoneChatKind,
  PHONE_CHAT_ROUTES,
  type PhoneChatLink,
  type PhoneChatStatus,
  type PhoneChatTarget,
} from "@brewbot/contracts/phone-chat";
import { isString } from "@brewbot/contracts/runtime-values";
import { createBrewBotLogger, registerSecretValue } from "@brewbot/logging";
import { Effect, Result, Schema, Semaphore } from "effect";
import { z } from "zod";
import { runCauseEffect } from "../../backend/effect-boundary";
import { isMissingFileError } from "../../backend/storage/file-errors";
import { applicationContentType } from "../files/application-content-type";
import { readBodyWithin } from "../http-body";
import { readPreferenceFile, writePreferenceFile } from "../preferences/preference-file";
import type { PhoneChatData } from "./phone-chat-data";
import { isPrivateAddress, type PhoneChatAddress, phoneChatAddresses } from "./phone-chat-network";

const logger = createBrewBotLogger("phone-chat");

const PAGE_FILE = "phone-chat.html";
const ASSET_PATH = /^\/assets\/([\w-]+(?:\.[\w-]+)*\.[a-z0-9]+)$/u;
const BEARER = /^Bearer ([A-Za-z0-9_-]+)$/u;
const CHANNEL_POSITION = /^\d{1,15}$/u;
const MAX_BODY_BYTES = INPUT_LIMITS.messageText * 4 + 4096;
const COMPRESS_LIMIT_BYTES = 1_024;
const COMPRESS_CACHE_BYTES = 32 * 1_024 * 1_024;
const COMPRESSIBLE = /^(text\/(html|javascript|css));/u;

let cachedHostName: string | null = null;

function computerHostName(): string {
  if (cachedHostName) return cachedHostName;
  const found =
    process.platform === "darwin"
      ? (() => {
          try {
            return execFileSync("scutil", ["--get", "LocalHostName"], { encoding: "utf8" }).trim();
          } catch {
            return hostname();
          }
        })()
      : hostname();
  cachedHostName = found || hostname();
  return cachedHostName;
}

const SECURITY_HEADERS = { "x-content-type-options": "nosniff", "referrer-policy": "no-referrer" };
const PAGE_POLICY = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join("; ");

const storedSchema = z.object({
  version: z.literal(1),
  token: z.string().min(1),
  port: z.number().int().min(1).max(65_535),
});
const targetFields = { kind: z.enum(["agent", "channel"]), id: z.string().min(1).max(INPUT_LIMITS.identifier) };
const readSchema = z.object({ ...targetFields, through: z.string().min(1).max(INPUT_LIMITS.identifier) });
const sendSchema = z.object({
  ...targetFields,
  text: z.string().trim().min(1).max(INPUT_LIMITS.messageText),
  messageId: z.string().regex(/^[a-f0-9]{32}$/u),
});
const approveSchema = z.custom<SlpcApproveInput>(isSlpcApproveInput);

export class PhoneChatFailed extends Schema.TaggedError<PhoneChatFailed>()("PhoneChatFailed", {
  cause: Schema.Defect(),
}) {}

interface SecretCipher {
  encrypt: (value: string) => Buffer;
  decrypt: (value: Buffer) => string;
}

export interface PhoneChatServerOptions {
  path: string;
  cipher: SecretCipher;
  rendererRoot: string;
  data: PhoneChatData;
  addresses?: () => PhoneChatAddress[];
  occupiedPorts?: ReadonlySet<number>;
  hostName?: () => string;
}

interface Answer {
  status: number;
  body: unknown;
}

export class PhoneChatServer {
  readonly #options: PhoneChatServerOptions;
  readonly #lock = Semaphore.makeUnsafe(1);
  readonly #compressed = new Map<string, Buffer>();
  #compressedBytes = 0;
  #server: Server | null = null;
  #port = 0;
  #token: Buffer = Buffer.alloc(0);
  #portMoved = false;

  constructor(options: PhoneChatServerOptions) {
    this.#options = options;
  }

  readonly start = Effect.fn("PhoneChatServer.start")(function* (this: PhoneChatServer) {
    yield* this.#lock.withPermit(
      Effect.gen({ self: this }, function* () {
        const stored = yield* this.#read();
        if (!stored) return;
        this.#portMoved = stored.port !== this.#port && this.#port !== 0;
        yield* this.#open(stored.token, stored.port);
        if (this.#port !== stored.port) {
          this.#portMoved = true;
          yield* this.#write(stored.token);
        }
      }).pipe(
        Effect.catch((failure) =>
          Effect.sync(() => logger.warn("The phone chat did not start. It stays off.", failure.cause)),
        ),
      ),
    );
  }).bind(this);

  readonly status = Effect.fn("PhoneChatServer.status")(function* (this: PhoneChatServer) {
    return yield* this.#lock.withPermit(Effect.sync(() => this.#status()));
  }).bind(this);

  readonly create = Effect.fn("PhoneChatServer.create")(function* (this: PhoneChatServer) {
    return yield* this.#lock.withPermit(
      Effect.gen({ self: this }, function* () {
        const previous = this.#server ? this.#token : null;
        const token = randomBytes(32).toString("base64url");
        yield* this.#open(token, this.#port);
        yield* this.#write(token).pipe(
          Effect.tapError(() =>
            previous
              ? Effect.sync(() => {
                  this.#token = previous;
                })
              : this.#close(),
          ),
        );
        this.#portMoved = false;
        logger.info("The phone chat has a new link.");
        return this.#status();
      }).pipe(Effect.uninterruptible),
    );
  }).bind(this);

  readonly remove = Effect.fn("PhoneChatServer.remove")(function* (this: PhoneChatServer) {
    return yield* this.#lock.withPermit(
      Effect.gen({ self: this }, function* () {
        this.#portMoved = false;
        yield* phoneChatIO(() => rm(this.#options.path, { force: true }));
        yield* this.#close();
        logger.info("The phone chat is off.");
        return this.#status();
      }).pipe(Effect.uninterruptible),
    );
  }).bind(this);

  readonly stop = Effect.fn("PhoneChatServer.stop")(function* (this: PhoneChatServer) {
    yield* this.#lock.withPermit(Effect.suspend(() => this.#close()));
  }).bind(this);

  #status(): PhoneChatStatus {
    if (!this.#server) return { on: false, links: [], portMoved: false };
    const addresses = this.#options.addresses?.() ?? phoneChatAddresses(networkInterfaces());
    const links: PhoneChatLink[] = addresses.map(({ address, network }) => ({
      url: `http://${address}:${this.#port}/#${this.#token.toString()}`,
      network,
    }));
    if (addresses.some(({ network }) => network === "local")) {
      const name = `${(this.#options.hostName?.() ?? computerHostName()).replace(/\..*$/u, "")}.local`;
      if (isDirectHostName(name)) {
        links.push({ url: `http://${name}:${this.#port}/#${this.#token.toString()}`, network: "name" });
      }
    }
    return { on: true, links, portMoved: this.#portMoved };
  }

  #read(): Effect.Effect<{ token: string; port: number } | null, PhoneChatFailed> {
    const { path, cipher } = this.#options;
    return readPreferenceFile(path, (input) => {
      const stored = storedSchema.parse(input);
      return { token: cipher.decrypt(Buffer.from(stored.token, "base64")), port: stored.port };
    }).pipe(
      Effect.catch(({ cause }) =>
        isMissingFileError(cause) ? Effect.succeed(null) : Effect.fail(new PhoneChatFailed({ cause })),
      ),
    );
  }

  #write(token: string): Effect.Effect<void, PhoneChatFailed> {
    const { path, cipher } = this.#options;
    return Effect.try({
      try: () => cipher.encrypt(token).toString("base64"),
      catch: (cause) => new PhoneChatFailed({ cause }),
    }).pipe(
      Effect.flatMap((encrypted) =>
        writePreferenceFile(path, { version: 1, token: encrypted, port: this.#port }, { createDirectory: true }),
      ),
      Effect.mapError(({ cause }) => new PhoneChatFailed({ cause })),
    );
  }

  #open(token: string, port: number): Effect.Effect<void, PhoneChatFailed> {
    return Effect.gen({ self: this }, function* () {
      registerSecretValue(token);
      if (!this.#server) {
        const server = createServer((request, response) => void this.#handle(request, response));
        const bound = yield* Effect.result(listen(server, port, this.#options.occupiedPorts));
        if (Result.isFailure(bound)) {
          if (port === 0) return yield* bound.failure;
          logger.warn(`Port ${port} of the phone chat is not free. The phone chat gets a new link.`);
          yield* listen(server, 0);
        }
        const address = server.address();
        if (!address || isString(address)) {
          server.close();
          return yield* new PhoneChatFailed({ cause: new Error("Unable to bind the phone chat.") });
        }
        this.#server = server;
        this.#port = address.port;
      }
      this.#token = Buffer.from(token);
    });
  }

  #close(): Effect.Effect<void> {
    const server = this.#server;
    this.#server = null;
    this.#token = Buffer.alloc(0);
    if (!server) return Effect.void;
    return Effect.callback<void>((resume) => {
      server.close(() => resume(Effect.void));
      server.closeAllConnections();
    });
  }

  async #handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    try {
      if (!isPrivateAddress(request.socket.remoteAddress)) {
        request.socket.destroy();
        return;
      }
      const url = new URL(request.url ?? "/", "http://phone-chat");
      if (!url.pathname.startsWith("/api/")) return await this.#sendPage(request, response, url.pathname);
      if (!this.#authorized(request)) return sendJson(response, { status: 401, body: { error: "not_paired" } });
      sendJson(response, await this.#answer(request, url));
    } catch (error) {
      logger.warn("A phone chat request failed.", error);
      if (!response.headersSent) sendJson(response, { status: 500, body: { error: "failed" } });
    }
  }

  async #answer(request: IncomingMessage, url: URL): Promise<Answer> {
    const { data } = this.#options;
    switch (`${request.method} ${url.pathname}`) {
      case `GET ${PHONE_CHAT_ROUTES.chats}`:
        return ok(data.chats());
      case `GET ${PHONE_CHAT_ROUTES.messages}`: {
        const kind = url.searchParams.get("kind");
        const id = url.searchParams.get("id");
        const before = url.searchParams.get("before");
        if (!isPhoneChatKind(kind) || !id) return INVALID;
        if (before !== null && !validPosition(kind, before)) return INVALID;
        if (!data.has({ kind, id })) return NOT_FOUND;
        return ok(await runCauseEffect(data.page({ kind, id }, before)));
      }
      case `POST ${PHONE_CHAT_ROUTES.read}`: {
        const input = await readInput(request, readSchema);
        if (!input || !validPosition(input.kind, input.through)) return INVALID;
        if (!data.has(input)) return NOT_FOUND;
        await runCauseEffect(data.read(input, input.through));
        return ok({});
      }
      case `POST ${PHONE_CHAT_ROUTES.messages}`: {
        const input = await readInput(request, sendSchema);
        if (!input) return INVALID;
        if (!data.has(input)) return NOT_FOUND;
        await runCauseEffect(data.send(input));
        return ok({});
      }
      case `GET ${PHONE_CHAT_ROUTES.work}`: {
        const id = url.searchParams.get("id");
        if (!id) return INVALID;
        const items = data.has({ kind: "channel", id }) ? await Effect.runPromise(data.work(id)) : null;
        return items ? ok(items) : NOT_FOUND;
      }
      case `POST ${PHONE_CHAT_ROUTES.work}`: {
        const input = await readInput(request, approveSchema);
        if (!input) return INVALID;
        if (!data.has({ kind: "channel", id: input.channelId })) return NOT_FOUND;
        return ok(await Effect.runPromise(data.approve(input)));
      }
      default:
        return NOT_FOUND;
    }
  }

  #compressedFor(file: string, body: Buffer): Buffer {
    const hit = this.#compressed.get(file);
    if (hit) {
      this.#compressed.delete(file);
      this.#compressed.set(file, hit);
      return hit;
    }
    const data = gzipSync(body);
    this.#compressed.set(file, data);
    this.#compressedBytes += data.length;
    while (this.#compressedBytes > COMPRESS_CACHE_BYTES && this.#compressed.size > 1) {
      const oldest = this.#compressed.keys().next().value;
      if (oldest === undefined) break;
      this.#compressedBytes -= this.#compressed.get(oldest)?.length ?? 0;
      this.#compressed.delete(oldest);
    }
    return data;
  }

  async #sendPage(request: IncomingMessage, response: ServerResponse, path: string): Promise<void> {
    const asset = ASSET_PATH.exec(path)?.[1];
    if (request.method !== "GET" || (path !== "/" && !asset)) return sendJson(response, NOT_FOUND);
    const file = asset ? join("assets", asset) : PAGE_FILE;
    let body: Buffer;
    try {
      body = await readFile(join(this.#options.rendererRoot, file));
    } catch {
      return sendJson(response, NOT_FOUND);
    }
    const cache = asset
      ? { "cache-control": "public, max-age=31536000, immutable" }
      : { "cache-control": "no-store", "content-security-policy": PAGE_POLICY };
    const acceptsGzip = /\bgzip\b/u.test(request.headers["accept-encoding"] ?? "");
    const compressible = COMPRESSIBLE.test(applicationContentType(file));
    const headers = {
      ...SECURITY_HEADERS,
      ...cache,
      "content-type": applicationContentType(file),
      vary: "Accept-Encoding",
    };
    if (acceptsGzip && compressible && body.length >= COMPRESS_LIMIT_BYTES) {
      response.writeHead(200, { ...headers, "content-encoding": "gzip" }).end(this.#compressedFor(file, body));
      return;
    }
    response.writeHead(200, { ...headers, "content-length": body.length }).end(body);
  }

  #authorized(request: IncomingMessage): boolean {
    const candidate = Buffer.from(BEARER.exec(request.headers.authorization ?? "")?.[1] ?? "");
    return this.#token.length > 0 && candidate.length === this.#token.length && timingSafeEqual(candidate, this.#token);
  }
}

const INVALID: Answer = { status: 400, body: { error: "invalid" } };
const NOT_FOUND: Answer = { status: 404, body: { error: "not_found" } };

function ok(body: unknown): Answer {
  return { status: 200, body };
}

function validPosition(kind: PhoneChatTarget["kind"], value: string): boolean {
  return kind === "agent" || CHANNEL_POSITION.test(value);
}

async function readInput<Input>(request: IncomingMessage, schema: z.ZodType<Input>): Promise<Input | null> {
  const body = await readBodyWithin(request, MAX_BODY_BYTES);
  if (body === null) return null;
  try {
    return schema.parse(JSON.parse(body.toString("utf8")));
  } catch {
    return null;
  }
}

function sendJson(response: ServerResponse, { status, body }: Answer): void {
  response
    .writeHead(status, { ...SECURITY_HEADERS, "content-type": "application/json", "cache-control": "no-store" })
    .end(JSON.stringify(body));
}

function phoneChatIO<A>(operation: () => Promise<A>): Effect.Effect<A, PhoneChatFailed> {
  return Effect.tryPromise({ try: operation, catch: (cause) => new PhoneChatFailed({ cause }) });
}

function listen(server: Server, port: number, occupied?: ReadonlySet<number>): Effect.Effect<void, PhoneChatFailed> {
  return phoneChatIO(
    () =>
      new Promise<void>((resolve, reject) => {
        if (occupied?.has(port)) {
          reject(new Error("the port is busy"));
          return;
        }
        server.once("error", reject);
        server.listen(port, "0.0.0.0", () => {
          server.off("error", reject);
          resolve();
        });
      }),
  );
}
