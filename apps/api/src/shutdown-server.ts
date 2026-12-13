import type { ServerType } from "@hono/node-server";
import type { NodeWebSocket } from "@hono/node-ws";
import { shutdownEventBus } from "./events";
import { stopActiveImports } from "./import/runs/stop-active-imports";
import { shutdownScheduler } from "./scheduler";
import { drainPasswordResetDeliveries } from "./utils/password-reset-delivery";
import { drainSignInEmails } from "./utils/sign-in-email-tasks";
import { shutdownWebSocketAdapter } from "./ws";

// Use a single deadline for the whole shutdown, leaving headroom for the
// container runtime's default 10-second stop grace period.
export async function shutdownServer(
  server: ServerType,
  sockets: NodeWebSocket["wss"],
  stopWebhookWorker: () => Promise<void>,
  timeoutMs = 9_000,
) {
  const closed = new Promise<void>((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
  // close() reaps sockets already idle at shutdown. In-flight responses can
  // subsequently leave keep-alive sockets open for several more seconds.
  const idleTimer =
    "closeIdleConnections" in server
      ? setInterval(() => server.closeIdleConnections(), 100)
      : undefined;
  shutdownScheduler();
  sockets.close();
  for (const socket of sockets.clients)
    socket.close(1001, "Server shutting down");
  const terminateSockets = () => {
    for (const socket of sockets.clients) socket.terminate();
  };
  const socketTimer = setTimeout(terminateSockets, 1_000);

  const drain = async () => {
    // The worker only consumes durable deliveries. An outbound call should
    // never hold up event handlers, email or the socket adapter.
    const worker = Promise.allSettled([stopWebhookWorker()]);
    const stopped = await Promise.allSettled([closed, stopActiveImports()]);
    await shutdownEventBus();
    const flushed = await Promise.allSettled([
      shutdownWebSocketAdapter(),
      drainPasswordResetDeliveries(),
      drainSignInEmails(),
    ]);
    return [...stopped, ...flushed, ...(await worker)].every(
      (result) => result.status === "fulfilled" && result.value !== false,
    );
  };

  let deadline: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      drain(),
      new Promise<false>((resolve) => {
        deadline = setTimeout(() => {
          terminateSockets();
          if ("closeAllConnections" in server) server.closeAllConnections();
          resolve(false);
        }, timeoutMs);
      }),
    ]);
  } finally {
    clearTimeout(deadline);
    clearTimeout(socketTimer);
    clearInterval(idleTimer);
  }
}
