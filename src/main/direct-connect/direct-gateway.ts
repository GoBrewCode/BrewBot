import { X509Certificate } from "node:crypto";
import { existsSync } from "node:fs";
import { connect, type Socket } from "node:net";
import { hostname, networkInterfaces } from "node:os";
import { pipeline } from "node:stream";
import { createServer, type Server } from "node:tls";
import { type DirectHost, isDirectHostName } from "@brewbot/contracts/invite-links";
import { sourceText } from "@brewbot/i18n/source";
import { Effect, Semaphore } from "effect";
import { z } from "zod";
import { isMissingFileError } from "../../backend/storage/file-errors";
import { isPrivateAddress, phoneChatAddresses } from "../phone-chat/phone-chat-network";
import { readPreferenceFile, writePreferenceFile } from "../preferences/preference-file";
import type { TokenCipher } from "../remote-servers/remote-server-store";
import { RemoteWorkflowError, remoteCall, remoteDecode } from "../remote-servers/remote-service-effects";
import { certificatePin, createSelfSignedCertificate } from "./self-signed-certificate";

const HANDSHAKE_TIMEOUT_MS = 10_000;

const storedSchema = z.object({
  version: z.literal(1),
  certificate: z.string().min(1),
  privateKey: z.string().min(1),
  port: z.number().int().min(0).max(65_535),
});

export class DirectGateway {
  readonly #path: string;
  readonly #cipher: TokenCipher;
  readonly #lock = Semaphore.makeUnsafe(1);
  readonly #sockets = new Set<Socket>();
  #server: Server | null = null;
  #port = 0;
  #certificate = "";

  constructor(options: { path: string; cipher: TokenCipher }) {
    this.#path = options.path;
    this.#cipher = options.cipher;
  }

  get used(): boolean {
    return existsSync(this.#path);
  }

  host(): DirectHost {
    if (!this.#server) throw new Error(sourceText("error.host.publishBeforeInvite"));
    const addresses = phoneChatAddresses(networkInterfaces());
    const name = `${hostname().replace(/\..*$/u, "")}.local`;
    const hosts = [
      ...addresses.filter(({ network }) => network === "local").map(({ address }) => address),
      ...(isDirectHostName(name) ? [name] : []),
      ...addresses.filter(({ network }) => network === "tailscale").map(({ address }) => address),
    ];
    return { hosts, port: this.#port, certificate: this.#certificate };
  }

  readonly start = Effect.fn("DirectGateway.start")(
    function* (this: DirectGateway, apiPort: number) {
      yield* this.#close();
      const stored = yield* this.#read();
      const { certificate, privateKey } = stored ?? createSelfSignedCertificate();
      const server = yield* remoteDecode(() =>
        createServer(
          {
            cert: certificate,
            key: privateKey,
            minVersion: "TLSv1.3",
            handshakeTimeout: HANDSHAKE_TIMEOUT_MS,
            noDelay: true,
          },
          (socket) => {
            pipeline(socket, connect({ port: apiPort, host: "127.0.0.1", noDelay: true }), socket, () => undefined);
          },
        ),
      );
      server.on("connection", (socket: Socket) => {
        if (!isPrivateAddress(socket.remoteAddress)) return socket.destroy();
        this.#sockets.add(socket);
        socket.once("close", () => this.#sockets.delete(socket));
      });
      server.on("tlsClientError", (_error, socket) => socket.destroy());
      this.#port = yield* remoteCall(() =>
        listen(server, stored?.port ?? 0).catch((error) => {
          if (!stored?.port) throw error;
          return listen(server, 0);
        }),
      );
      this.#server = server;
      this.#certificate = certificatePin(new X509Certificate(certificate).raw);
      if (stored?.port === this.#port) return;
      const encrypted = yield* remoteDecode(() => this.#cipher.encrypt(privateKey).toString("base64"));
      yield* writePreferenceFile(
        this.#path,
        { version: 1, certificate, privateKey: encrypted, port: this.#port },
        { createDirectory: true },
      ).pipe(Effect.mapError(({ cause }) => new RemoteWorkflowError({ cause })));
    },
    (operation) => this.#lock.withPermit(Effect.uninterruptible(operation)),
  ).bind(this);

  readonly stop = () => this.#lock.withPermit(this.#close());

  #read() {
    return readPreferenceFile(this.#path, (input) => {
      const stored = storedSchema.parse(input);
      return { ...stored, privateKey: this.#cipher.decrypt(Buffer.from(stored.privateKey, "base64")) };
    }).pipe(
      Effect.catch(({ cause }) =>
        isMissingFileError(cause) ? Effect.succeed(null) : Effect.fail(new RemoteWorkflowError({ cause })),
      ),
    );
  }

  #close(): Effect.Effect<void> {
    return Effect.suspend(() => {
      const server = this.#server;
      this.#server = null;
      if (!server) return Effect.void;
      return Effect.callback<void>((resume) => {
        server.close(() => resume(Effect.void));
        for (const socket of this.#sockets) socket.destroy();
      });
    });
  }
}

function listen(server: Server, port: number): Promise<number> {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "0.0.0.0", () => {
      server.removeListener("error", reject);
      const address = server.address();
      if (address === null || typeof address === "string") reject(new Error(sourceText("error.team.bindFailed")));
      else resolve(address.port);
    });
  });
}
