import type { ServerType } from "@hono/node-server";
import type { NodeWebSocket } from "@hono/node-ws";
import { stopActiveRequestLeases } from "./database/with-request-lease";
import { shutdownEventBus } from "./events";
import { stopActiveImports } from "./import/runs/stop-active-imports";
import { stopPluginJobs } from "./plugin-host";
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
  stopPluginJobs();
  sockets.close();
  for (const socket of sockets.clients)
    socket.close(1001, "Server shutting down");
  const terminateSockets = () => {
    for (const socket of sockets.clients) socket.terminate();
  };
  const socketTimer = setTimeout(terminateSockets, 1_000);

  const pending = new Set<string>();
  let complete = true;
  async function phase(name: string, run: () => Promise<unknown>) {
    pending.add(name);
    try {
      if ((await run()) === false) {
        console.warn("Shutdown did not finish", { phase: name });
        complete = false;
      }
    } catch (error) {
      console.warn("Shutdown step failed", {
        phase: name,
        error: error instanceof Error ? error.constructor.name : typeof error,
      });
      complete = false;
    } finally {
      pending.delete(name);
    }
  }

  const drain = async () => {
    const worker = phase("webhook worker", stopWebhookWorker);
    await Promise.all([
      phase("HTTP server", () => closed),
      phase("request leases", stopActiveRequestLeases),
      phase("imports", stopActiveImports),
    ]);
    await phase("event handlers", shutdownEventBus);
    await Promise.all([
      phase("WebSocket adapter", shutdownWebSocketAdapter),
      phase("password resets", drainPasswordResetDeliveries),
      phase("sign-in emails", drainSignInEmails),
      worker,
    ]);
    return complete;
  };

  let deadline: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      drain(),
      new Promise<false>((resolve) => {
        deadline = setTimeout(() => {
          console.warn("Shutdown deadline exceeded", { pending: [...pending] });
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
