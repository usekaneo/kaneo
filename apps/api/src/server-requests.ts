import type { IncomingMessage } from "node:http";
import type { Duplex } from "node:stream";
import type { NodeWebSocket } from "@hono/node-ws";
import type { serve, ServerType } from "@hono/node-server";
import { trackEventWork } from "./events/pending";

type Handler = Parameters<typeof serve>[0]["fetch"];

export function serverRequests(handle: Handler) {
  let stopping = false;
  const pendingUpgrades = new Set<Duplex>();
  const fetch: Handler = (...args) => {
    // A connection active at server.close() can still send another request.
    if (stopping)
      return new Response(null, {
        status: 503,
        headers: { Connection: "close" },
      });
    // A disconnected client can release the socket while its write is in flight.
    return trackEventWork(Promise.resolve(handle(...args)));
  };
  return {
    fetch,
    trackUpgrades(server: ServerType, sockets: NodeWebSocket["wss"]) {
      // node-ws authorizes upgrades separately from the fetch handler.
      server.on("upgrade", (_request: IncomingMessage, socket: Duplex) => {
        if (stopping) {
          socket.destroy();
          return;
        }
        pendingUpgrades.add(socket);
        socket.once("close", () => pendingUpgrades.delete(socket));
      });
      sockets.on("connection", (_ws, request) =>
        pendingUpgrades.delete(request.socket),
      );
    },
    stop() {
      if (stopping) return false;
      stopping = true;
      for (const socket of pendingUpgrades) socket.destroy();
      pendingUpgrades.clear();
      return true;
    },
  };
}
