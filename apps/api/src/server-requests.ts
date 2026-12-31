import type { IncomingMessage } from "node:http";
import type { Duplex } from "node:stream";
import type { NodeWebSocket } from "@hono/node-ws";
import type { serve, ServerType } from "@hono/node-server";
import { trackEventWork } from "./events/pending";

type Handler = Parameters<typeof serve>[0]["fetch"];

export function serverRequests(handle: Handler) {
  let stopping = false;
  const pendingUpgrades = new Set<Duplex>();
  let drained: (() => void) | undefined;
  function handoff(socket: Duplex) {
    if (pendingUpgrades.delete(socket) && !pendingUpgrades.size) drained?.();
  }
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
        socket.once("close", () => handoff(socket));
      });
      sockets.on("connection", (_ws, request) => handoff(request.socket));
    },
    stop() {
      if (stopping) return false;
      stopping = true;
      return true;
    },
    async drainUpgrades(graceMs: number) {
      if (!pendingUpgrades.size) return;
      // Let node-ws finish a prompt denial or hand the connection to wss.
      // A stalled authorization must leave time for accepted writes to drain.
      let timer: ReturnType<typeof setTimeout> | undefined;
      await new Promise<void>((resolve) => {
        drained = resolve;
        timer = setTimeout(resolve, graceMs);
      });
      clearTimeout(timer);
      drained = undefined;
      for (const socket of pendingUpgrades) socket.destroy();
      pendingUpgrades.clear();
    },
  };
}
