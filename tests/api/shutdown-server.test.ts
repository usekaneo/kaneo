import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { serve } from "@hono/node-server";
import { createNodeWebSocket } from "@hono/node-ws";
import { Hono } from "hono";
import { afterEach, expect, it, vi } from "vite-plus/test";
import {
  publishEvent,
  shutdownEventBus,
  subscribeToEvent,
} from "../../apps/api/src/events";
import { shutdownServer } from "../../apps/api/src/shutdown-server";
import { shutdownWebSocketAdapter } from "../../apps/api/src/ws";

vi.mock("../../apps/api/src/import/runs/stop-active-imports", () => ({
  stopActiveImports: vi.fn(async () => {}),
}));
vi.mock("../../apps/api/src/scheduler", () => ({ shutdownScheduler: vi.fn() }));
vi.mock("../../apps/api/src/ws", () => ({
  shutdownWebSocketAdapter: vi.fn(async () => {}),
}));

afterEach(async () => {
  await shutdownEventBus();
  vi.clearAllMocks();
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
  const server = serve({ fetch: app.fetch, hostname: "127.0.0.1", port: 0 });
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
    const stopping = shutdownServer(server, ws.wss, async () => {}, 2_000);
    expect(server.listening).toBe(false);
    expect((await closed)[0].code).toBe(1001);
    commit.resolve();
    expect(await (await request).text()).toBe("saved");
    expect(calls).toEqual(["handler"]);
    delivery.resolve();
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

it("bounds the whole shutdown when a worker never settles", async () => {
  const app = new Hono();
  const { wss } = createNodeWebSocket({ app });
  const server = serve({ fetch: app.fetch, hostname: "127.0.0.1", port: 0 });
  await once(server, "listening");
  const worker = Promise.withResolvers<void>();
  try {
    expect(await shutdownServer(server, wss, () => worker.promise, 25)).toBe(
      false,
    );
    expect(server.listening).toBe(false);
    expect(shutdownWebSocketAdapter).toHaveBeenCalledOnce();
  } finally {
    worker.resolve();
    if (server.listening) server.close();
  }
});
