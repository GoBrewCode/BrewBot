import { createServer, type Socket } from "node:net";
import { pipeline } from "node:stream";
import { connect, type TLSSocket } from "node:tls";
import type { DirectHost } from "@brewbot/contracts/invite-links";
import { sourceText } from "@brewbot/i18n/source";
import { listenLoopback } from "../listen-loopback";
import { certificatePin } from "./self-signed-certificate";

const CONNECT_TIMEOUT_MS = 4_000;
const KEEP_ALIVE_MS = 30_000;

export interface DirectTunnel {
  url: string;
  close(): void;
}

export async function openDirectTunnel(host: DirectHost): Promise<DirectTunnel> {
  const sockets = new Set<Socket>();
  let reached = host.hosts[0];

  async function reach(): Promise<TLSSocket> {
    let failure: unknown;
    for (const name of new Set([reached, ...host.hosts])) {
      if (name === undefined) continue;
      try {
        const remote = await connectTo(name, host);
        reached = name;
        return remote;
      } catch (error) {
        failure = error;
      }
    }
    throw failure;
  }

  const server = createServer({ noDelay: true }, (socket) => {
    sockets.add(socket);
    socket.once("close", () => sockets.delete(socket));
    socket.on("error", () => socket.destroy());
    reach().then(
      (remote) => pipeline(socket, remote, socket, () => undefined),
      () => socket.destroy(),
    );
  });
  const port = await listenLoopback(server, () => new Error(sourceText("error.team.bindFailed")));
  return {
    url: `http://127.0.0.1:${port}`,
    close: () => {
      server.close();
      for (const socket of sockets) socket.destroy();
    },
  };
}

function connectTo(name: string, host: DirectHost): Promise<TLSSocket> {
  return new Promise((resolve, reject) => {
    const socket = connect({
      host: name,
      port: host.port,
      family: 4,
      minVersion: "TLSv1.3",
      // The invitation pins the exact certificate, so there is no authority to check.
      rejectUnauthorized: false,
    });
    const timer = setTimeout(
      () => socket.destroy(new Error(sourceText("error.remote.hostOffline"))),
      CONNECT_TIMEOUT_MS,
    );
    socket.once("error", reject);
    socket.once("close", () => {
      clearTimeout(timer);
      reject(new Error(sourceText("error.remote.hostOffline")));
    });
    socket.once("secureConnect", () => {
      clearTimeout(timer);
      if (certificatePin(socket.getPeerCertificate().raw) !== host.certificate) {
        socket.destroy(new Error(sourceText("error.remote.identityNotVerified")));
        return;
      }
      socket.setNoDelay(true);
      socket.setKeepAlive(true, KEEP_ALIVE_MS);
      resolve(socket);
    });
  });
}
