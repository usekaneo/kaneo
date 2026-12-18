import { once } from "node:events";
import { createConnection, type AddressInfo } from "node:net";
import { serve } from "@hono/node-server";
import { createNodeWebSocket } from "@hono/node-ws";
import { Hono } from "hono";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { stopActiveRequestLeases } from "../../apps/api/src/database/with-request-lease";
import {
  publishEvent,
  shutdownEventBus,
  subscribeToEvent,
} from "../../apps/api/src/events";
import { stopPluginJobs } from "../../apps/api/src/plugin-host";
import { shutdownScheduler } from "../../apps/api/src/scheduler";
import { serverRequests } from "../../apps/api/src/server-requests";
import { shutdownServer } from "../../apps/api/src/shutdown-server";
import { shutdownWebSocketAdapter } from "../../apps/api/src/ws";

vi.mock("../../apps/api/src/database/with-request-lease", () => ({
  stopActiveRequestLeases: vi.fn(async () => true),
}));
vi.mock("../../apps/api/src/import/runs/stop-active-imports", () => ({
  stopActiveImports: vi.fn(async () => {}),
}));
vi.mock("../../apps/api/src/plugin-host", () => ({ stopPluginJobs: vi.fn() }));
vi.mock("../../apps/api/src/scheduler", () => ({ shutdownScheduler: vi.fn() }));
vi.mock("../../apps/api/src/ws", () => ({
  shutdownWebSocketAdapter: vi.fn(async () => {}),
}));

afterEach(async () => {
  await shutdownEventBus();
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

it("closes upgraded sockets and drains requests, handlers and deliveries in order", async () => {
  const entered = Promise.withResolvers<void>();
  const commit = Promise.withResolvers<void>();
  const delivery = Promise.withResolvers<void>();
  const calls: string[] = [];
  await subscribeToEvent("test.created", async () => {
    calls.push("handler");
    await delivery.promise;
    calls.push("delivered");
  });
  vi.mocked(shutdownWebSocketAdapter).mockImplementationOnce(async () => {
    calls.push("adapter closed");
  });
  const app = new Hono();
  const ws = createNodeWebSocket({ app });
  app.get(
    "/ws",
    ws.upgradeWebSocket(() => ({})),
  );
  app.post("/task", async (c) => {
    entered.resolve();
    await commit.promise;
    await publishEvent("test.created", {});
    return c.text("saved");
  });
  const requests = serverRequests(app.fetch);
  const server = serve({
    fetch: requests.fetch,
    hostname: "127.0.0.1",
    port: 0,
  });
  requests.trackUpgrades(server, ws.wss);
  ws.injectWebSocket(server);
  await once(server, "listening");
  const host = `127.0.0.1:${(server.address() as AddressInfo).port}`;
  const socket = new WebSocket(`ws://${host}/ws`);
  try {
    await once(socket, "open");
    const closed = once(socket, "close");
    const request = fetch(`http://${host}/task`, { method: "POST" });
    await entered.promise;
    // Keep-alive after this response must not consume the shutdown budget.
    requests.stop();
    const stopping = shutdownServer(server, ws.wss, async () => {}, {
      timeoutMs: 2_000,
      drainUpgrades: requests.drainUpgrades,
    });
    expect(server.listening).toBe(false);
    expect(shutdownScheduler).toHaveBeenCalledOnce();
    expect(stopPluginJobs).toHaveBeenCalledOnce();
    expect(stopActiveRequestLeases).toHaveBeenCalledOnce();
    commit.resolve();
    expect(await (await request).text()).toBe("saved");
    expect(calls).toEqual(["handler"]);
    expect(socket.readyState).toBe(WebSocket.OPEN);
    delivery.resolve();
    expect((await closed)[0].code).toBe(1001);
    expect(await stopping).toBe(true);
    expect(calls).toEqual(["handler", "delivered", "adapter closed"]);
  } finally {
    delivery.resolve();
    commit.resolve();
    socket.close();
    for (const client of ws.wss.clients) client.terminate();
    if (server.listening) server.close();
  }
});

it("keeps subscribers for an accepted write even after its client and HTTP server close", async () => {
  const started = Promise.withResolvers<void>();
  const commit = Promise.withResolvers<void>();
  const handler = vi.fn(async () => {});
  await subscribeToEvent("test.detached", handler);
  const requests = serverRequests(async () => {
    started.resolve();
    await commit.promise;
    await publishEvent("test.detached", {});
    return new Response("saved");
  });
  const app = new Hono();
  const { wss } = createNodeWebSocket({ app });
  const server = serve({
    fetch: requests.fetch,
    hostname: "127.0.0.1",
    port: 0,
  });
  await once(server, "listening");
  const client = createConnection(
    (server.address() as AddressInfo).port,
    "127.0.0.1",
  );
  try {
    client.write(
      "POST /task HTTP/1.1\r\nHost: localhost\r\nContent-Length: 0\r\n\r\n",
    );
    await started.promise;
    client.destroy();
    requests.stop();
    const closed = once(server, "close");
    const stopping = shutdownServer(server, wss, async () => {}, {
      timeoutMs: 2_000,
      drainUpgrades: requests.drainUpgrades,
    });
    await closed;
    await new Promise((resolve) => setImmediate(resolve));
    expect(shutdownWebSocketAdapter).not.toHaveBeenCalled();
    commit.resolve();
    expect(await stopping).toBe(true);
    expect(handler).toHaveBeenCalledOnce();
  } finally {
    commit.resolve();
    client.destroy();
    if (server.listening) server.close();
  }
});

it.each(["denied", "stalled"])(
  "drains a %s upgrade without blocking shutdown",
  async (outcome) => {
    const authorizing = Promise.withResolvers<void>();
    const authorize = Promise.withResolvers<void>();
    const app = new Hono();
    const ws = createNodeWebSocket({ app });
    app.get("/ws", async (c) => {
      authorizing.resolve();
      await authorize.promise;
      return c.text("Forbidden", 403);
    });
    const requests = serverRequests(app.fetch);
    const server = serve({
      fetch: requests.fetch,
      hostname: "127.0.0.1",
      port: 0,
    });
    requests.trackUpgrades(server, ws.wss);
    ws.injectWebSocket(server);
    await once(server, "listening");
    const client = createConnection(
      (server.address() as AddressInfo).port,
      "127.0.0.1",
    );
    try {
      const closed = once(client, "close");
      let response = "";
      client.on("data", (chunk) => {
        response += chunk;
      });
      client.write(
        "GET /ws HTTP/1.1\r\nHost: localhost\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n",
      );
      await authorizing.promise;
      expect(ws.wss.clients.size).toBe(0);
      requests.stop();
      const stopping = shutdownServer(server, ws.wss, async () => {}, {
        timeoutMs: 500,
        drainUpgrades: requests.drainUpgrades,
      });
      if (outcome === "denied") {
        await new Promise((resolve) => setImmediate(resolve));
        authorize.resolve();
      }
      expect(await stopping).toBe(true);
      await closed;
      if (outcome === "denied")
        expect(response).toMatch(/^HTTP\/1\.1 403 Forbidden/);
      else expect(response).toBe("");
      expect(shutdownWebSocketAdapter).toHaveBeenCalledOnce();
    } finally {
      authorize.resolve();
      client.destroy();
      if (server.listening) server.close();
    }
  },
);

it("closes a previously accepted upgrade that authorizes during shutdown", async () => {
  const authorizing = Promise.withResolvers<void>();
  const allow = Promise.withResolvers<void>();
  const app = new Hono();
  const ws = createNodeWebSocket({ app });
  app.get(
    "/ws",
    async (_c, next) => {
      authorizing.resolve();
      await allow.promise;
      await next();
    },
    ws.upgradeWebSocket(() => ({})),
  );
  const requests = serverRequests(app.fetch);
  const server = serve({
    fetch: requests.fetch,
    hostname: "127.0.0.1",
    port: 0,
  });
  requests.trackUpgrades(server, ws.wss);
  ws.injectWebSocket(server);
  await once(server, "listening");
  const socket = new WebSocket(
    "ws://127.0.0.1:" + (server.address() as AddressInfo).port + "/ws",
  );
  try {
    const opened = vi.fn();
    socket.addEventListener("open", opened);
    const closed = once(socket, "close");
    await authorizing.promise;
    requests.stop();
    const stopping = shutdownServer(server, ws.wss, async () => {}, {
      timeoutMs: 1_000,
      drainUpgrades: requests.drainUpgrades,
    });
    allow.resolve();
    expect(await stopping).toBe(true);
    expect(opened).toHaveBeenCalledOnce();
    expect((await closed)[0].code).toBe(1001);
  } finally {
    allow.resolve();
    socket.close();
    for (const client of ws.wss.clients) client.terminate();
    if (server.listening) server.close();
  }
});

it("reports an incomplete lease release and still shuts down the adapter", async () => {
  const app = new Hono();
  const { wss } = createNodeWebSocket({ app });
  const server = serve({ fetch: app.fetch, hostname: "127.0.0.1", port: 0 });
  await once(server, "listening");
  const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.mocked(stopActiveRequestLeases).mockResolvedValueOnce(false);
  expect(await shutdownServer(server, wss, async () => {})).toBe(false);
  expect(shutdownWebSocketAdapter).toHaveBeenCalledOnce();
  expect(warning).toHaveBeenCalledWith("Shutdown did not finish", {
    phase: "request leases",
  });
});

it("bounds the whole shutdown when a worker never settles", async () => {
  const app = new Hono();
  const { wss } = createNodeWebSocket({ app });
  const server = serve({ fetch: app.fetch, hostname: "127.0.0.1", port: 0 });
  await once(server, "listening");
  const worker = Promise.withResolvers<void>();
  const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
  try {
    expect(
      await shutdownServer(server, wss, () => worker.promise, {
        timeoutMs: 25,
      }),
    ).toBe(false);
    expect(server.listening).toBe(false);
    expect(shutdownWebSocketAdapter).toHaveBeenCalledOnce();
    expect(warning).toHaveBeenCalledWith("Shutdown deadline exceeded", {
      pending: ["webhook worker"],
    });
  } finally {
    worker.resolve();
    if (server.listening) server.close();
  }
});

it("finishes an active request and refuses a later request on the same connection", async () => {
  const started = Promise.withResolvers<void>();
  const finish = Promise.withResolvers<void>();
  const handler = vi.fn(async () => {
    started.resolve();
    await finish.promise;
    return new Response("saved");
  });
  const requests = serverRequests(handler);
  const server = serve({
    fetch: requests.fetch,
    hostname: "127.0.0.1",
    port: 0,
  });
  await once(server, "listening");
  const client = createConnection(
    (server.address() as AddressInfo).port,
    "127.0.0.1",
  );
  const request = "GET /task HTTP/1.1\r\nHost: localhost\r\n\r\n";
  let responses = "";
  client.on("data", (chunk) => {
    responses += chunk.toString();
  });
  try {
    client.write(request);
    await started.promise;
    expect(requests.stop()).toBe(true);
    expect(requests.stop()).toBe(false);
    server.close();
    const ended = once(client, "end");
    client.write(request);
    finish.resolve();
    await ended;
    expect(handler).toHaveBeenCalledOnce();
    expect(responses).toMatch(
      /200 OK[\s\S]*saved[\s\S]*503 Service Unavailable/i,
    );
    expect(responses).toMatch(/Connection: close/i);
  } finally {
    finish.resolve();
    client.destroy();
    if (server.listening) server.close();
  }
});

it("identifies a rejected shutdown step without logging provider messages", async () => {
  const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
  const app = new Hono();
  const { wss } = createNodeWebSocket({ app });
  const server = serve({ fetch: app.fetch, hostname: "127.0.0.1", port: 0 });
  await once(server, "listening");
  const complete = await shutdownServer(server, wss, async () => {
    throw new TypeError("private message");
  });
  expect(complete).toBe(false);
  expect(warning.mock.calls).toEqual([
    ["Shutdown step failed", { phase: "webhook worker", error: "TypeError" }],
  ]);
});

it("drains events published while the Assistant worker stops", async () => {
  const app = new Hono();
  const { wss } = createNodeWebSocket({ app });
  const server = serve({ fetch: app.fetch, hostname: "127.0.0.1", port: 0 });
  await once(server, "listening");
  const delivered = vi.fn();
  await subscribeToEvent("test.assistant-shutdown", async () => {
    delivered();
  });
  const complete = await shutdownServer(server, wss, async () => {}, {
    timeoutMs: 2_000,
    stopAgentWorker: async () => {
      await new Promise<void>((resolve) => setImmediate(resolve));
      await publishEvent("test.assistant-shutdown", {});
    },
  });
  expect(complete).toBe(true);
  expect(delivered).toHaveBeenCalledOnce();
});
