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
  {
    timeoutMs = 9_000,
    drainUpgrades,
    stopAgentWorker,
  }: {
    timeoutMs?: number;
    stopAgentWorker?: () => Promise<void>;
    drainUpgrades?: (graceMs: number) => Promise<void>;
  } = {},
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
  // Stop upgrades on existing HTTP connections. Keep accepted WebSockets
  // open until local event work and pending broadcasts have reached them.
  server.removeAllListeners("upgrade");
  const terminateSockets = () => {
    for (const socket of sockets.clients) socket.terminate();
  };
  let socketTimer: ReturnType<typeof setTimeout> | undefined;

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
    // The HTTP close callback also waits for upgraded sockets. The request
    // tracker lets the event bus drain accepted writes independently.
    const http = phase("HTTP server", () => closed);
    const worker = phase("webhook worker", stopWebhookWorker);
    await Promise.all([
      phase("request leases", stopActiveRequestLeases),
      phase("imports", stopActiveImports),
      drainUpgrades &&
        phase("WebSocket handshakes", () =>
          drainUpgrades(Math.min(250, timeoutMs / 2)),
        ),
      ...(stopAgentWorker ? [phase("Assistant worker", stopAgentWorker)] : []),
    ]);
    const clients = phase(
      "WebSocket server",
      () =>
        new Promise<void>((resolve, reject) => {
          sockets.close((error) => (error ? reject(error) : resolve()));
        }),
    );
    await phase("event handlers", shutdownEventBus);
    await phase("WebSocket adapter", shutdownWebSocketAdapter);
    for (const socket of sockets.clients)
      socket.close(1001, "Server shutting down");
    if (sockets.clients.size) socketTimer = setTimeout(terminateSockets, 1_000);
    await Promise.all([
      http,
      clients,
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
