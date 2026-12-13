import { once } from "node:events";
import { serve } from "../../apps/api/node_modules/@hono/node-server";
import { createNodeWebSocket } from "../../apps/api/node_modules/@hono/node-ws";
import { Hono } from "hono";
import { expect, it } from "vite-plus/test";
import { publishEvent, subscribeToEvent } from "../../apps/api/src/events";
import { serverRequests } from "../../apps/api/src/server-requests";
import { shutdownServer } from "../../apps/api/src/shutdown-server";
import {
  addConnection,
  broadcastToProject,
  initializeWebSocketAdapter,
  removeConnection,
  shutdownWebSocketAdapter,
} from "../../apps/api/src/ws";
import { resetTestDatabase } from "./helpers/database";
import {
  createProjectFixture,
  createWorkspaceMember,
} from "./helpers/fixtures";

it("delivers a queued update and the last request's update before disconnecting a project socket", async () => {
  await resetTestDatabase();
  const { workspace, user } = await createWorkspaceMember();
  const { project } = await createProjectFixture({ workspaceId: workspace.id });
  const app = new Hono();
  const sockets = createNodeWebSocket({ app });
  app.get(
    "/ws",
    sockets.upgradeWebSocket(() => {
      let connection: ReturnType<typeof addConnection>;
      return {
        onOpen: (_, socket) => {
          connection = addConnection(
            project.id,
            socket,
            user.id,
            "client",
            workspace.id,
          );
        },
        onClose: () => removeConnection(project.id, connection),
      };
    }),
  );
  const entered = Promise.withResolvers<void>();
  const commit = Promise.withResolvers<void>();
  app.post("/task", async (c) => {
    entered.resolve();
    await commit.promise;
    await publishEvent("test.last-write", {});
    return c.text("saved");
  });
  const queue = (taskId: string) =>
    broadcastToProject(project.id, {
      type: "TASK_UPDATED",
      projectId: project.id,
      taskId,
    });
  await subscribeToEvent("test.last-write", async () => queue("last"));
  await initializeWebSocketAdapter();
  const requests = serverRequests(app.fetch);
  const server = serve({
    fetch: requests.fetch,
    hostname: "127.0.0.1",
    port: 0,
  });
  requests.trackUpgrades(server, sockets.wss);
  sockets.injectWebSocket(server);
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string")
    throw new Error("Missing test port");
  const host = "127.0.0.1:" + address.port;
  const socket = new WebSocket("ws://" + host + "/ws");
  try {
    await once(socket, "open");
    const received: string[] = [];
    socket.addEventListener("message", (e) =>
      received.push(JSON.parse(e.data).taskId),
    );
    const closed = once(socket, "close");
    const response = fetch("http://" + host + "/task", { method: "POST" });
    await entered.promise;
    queue("queued");
    requests.stop();
    const stopping = shutdownServer(server, sockets.wss, async () => {}, {
      timeoutMs: 2_000,
      drainUpgrades: requests.drainUpgrades,
    });
    commit.resolve();
    expect(await (await response).text()).toBe("saved");
    expect((await closed)[0].code).toBe(1001);
    expect(received).toEqual(["queued", "last"]);
    expect(await stopping).toBe(true);
  } finally {
    commit.resolve();
    socket.close();
    for (const client of sockets.wss.clients) client.terminate();
    if (server.listening) server.close();
    await shutdownWebSocketAdapter();
  }
});
