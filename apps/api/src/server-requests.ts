import type { serve } from "@hono/node-server";
import { trackEventWork } from "./events/pending";

type Handler = Parameters<typeof serve>[0]["fetch"];

export function serverRequests(handle: Handler) {
  let stopping = false;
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
    stop() {
      if (stopping) return false;
      stopping = true;
      return true;
    },
  };
}
