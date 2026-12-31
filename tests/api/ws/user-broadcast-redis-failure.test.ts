import type { WSContext } from "hono/ws";
import { drainEventWork } from "../../../apps/api/src/events/pending";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";

vi.mock("../../../apps/api/src/events", () => ({
  subscribeToEvent: vi.fn(),
  publishEvent: vi.fn(),
}));

const accessSync = vi.hoisted(() => vi.fn(async () => undefined));
const hasAccess = vi.hoisted(() => vi.fn(async () => false));
vi.mock("../../../apps/api/src/ws/workspace-access", () => ({
  syncWorkspaceAccess: accessSync,
  hasWorkspaceAccess: hasAccess,
}));
const sessionRows = vi.hoisted(() =>
  vi.fn(async (): Promise<Array<{ id: string }>> => []),
);
const apiKeyRows = vi.hoisted(() =>
  vi.fn(async (): Promise<Array<{ id: string }>> => []),
);
const workspaceRows = vi.hoisted(() =>
  vi.fn(async (): Promise<Array<{ archivedAt: Date | null }>> => []),
);
vi.mock("../../../apps/api/src/database", async () => {
  const schema = await import("../../../apps/api/src/database/schema");
  return {
    default: {
      select: () => ({
        from: (table: unknown) => ({
          where:
            table === schema.sessionTable
              ? sessionRows
              : table === schema.apikeyTable
                ? apiKeyRows
                : table === schema.workspaceTable
                  ? workspaceRows
                  : async () => [],
        }),
      }),
    },
    schema,
  };
});
const publish = vi.fn();
const listeners: Array<(p: string, c: string, d: string) => void> = [];
const subscriber = {
  psubscribe: vi.fn().mockResolvedValue(undefined),
  punsubscribe: vi.fn().mockResolvedValue(undefined),
  on: vi.fn((event: string, fn: (p: string, c: string, d: string) => void) => {
    if (event === "pmessage") listeners.push(fn);
  }),
  off: vi.fn(
    (_event: string, fn: (p: string, c: string, d: string) => void) => {
      const i = listeners.indexOf(fn);
      if (i >= 0) listeners.splice(i, 1);
    },
  ),
};

vi.mock("../../../apps/api/src/redis", () => ({
  isRedisConfigured: () => true,
  getRedisPub: () => ({ publish }),
  getRedisSub: () => subscriber,
  closeRedis: vi.fn().mockResolvedValue(undefined),
}));

import {
  addUserConnection,
  addConnection,
  removeConnection,
  broadcastToUser,
  initializeWebSocketAdapter,
  removeUserConnection,
  revokeApiKeyConnections,
  revokeSessionConnections,
  SESSION_ENDED_CLOSE_CODE,
  shutdownWebSocketAdapter,
} from "../../../apps/api/src/ws/index";

const USER_PATTERN = "kaneo:ws-user:*:broadcast";

function makeFakeWs() {
  const ws = { send: vi.fn(), close: vi.fn() };
  return ws as typeof ws & WSContext;
}

function emitUserBroadcast(payload: unknown, channelUserId = "user-1") {
  const data = JSON.stringify(payload);
  for (const fn of [...listeners]) {
    fn(USER_PATTERN, `kaneo:ws-user:${channelUserId}:broadcast`, data);
  }
}

beforeEach(async () => {
  publish.mockReset().mockResolvedValue(1);
  listeners.length = 0;
  subscriber.on.mockClear();
  accessSync.mockClear();
  await initializeWebSocketAdapter();
});

afterEach(async () => {
  await shutdownWebSocketAdapter();
  sessionRows.mockReset().mockResolvedValue([]);
  apiKeyRows.mockReset().mockResolvedValue([]);
  hasAccess.mockReset().mockResolvedValue(false);
  workspaceRows.mockReset().mockResolvedValue([]);
  vi.useRealTimers();
});

describe("broadcastToUser with the redis adapter", () => {
  it("still delivers locally when the publish fails", async () => {
    publish.mockRejectedValue(new Error("redis is down"));

    const ws = makeFakeWs();
    const conn = addUserConnection("user-1", ws);

    broadcastToUser("user-1", { type: "NOTIFICATION_CREATED" });
    await drainEventWork();

    expect(ws.send).toHaveBeenCalledTimes(1);

    removeUserConnection("user-1", conn);
  });

  it("delivers immediately without waiting for Redis and ignores its own echo", async () => {
    const ws = makeFakeWs();
    const conn = addUserConnection("user-1", ws);

    const message = { type: "NOTIFICATION_CREATED" };
    broadcastToUser("user-1", message);
    expect(ws.send).toHaveBeenCalledExactlyOnceWith(JSON.stringify(message));
    expect(publish).toHaveBeenCalledTimes(1);

    const published = JSON.parse(publish.mock.calls[0]?.[1]);
    expect(published.origin).toEqual(expect.any(String));

    emitUserBroadcast(published);

    expect(ws.send).toHaveBeenCalledTimes(1);

    removeUserConnection("user-1", conn);
  });

  it("only delivers a remote notification on the recipient's channel", () => {
    const ws = makeFakeWs();
    const conn = addUserConnection("user-1", ws);
    const payload = {
      userId: "user-1",
      message: { type: "NOTIFICATION_CREATED" },
      origin: "some-other-instance",
    };
    try {
      emitUserBroadcast(payload, "user-2");
      expect(ws.send).not.toHaveBeenCalled();
      emitUserBroadcast(payload);
      expect(ws.send).toHaveBeenCalledExactlyOnceWith(
        JSON.stringify(payload.message),
      );
    } finally {
      removeUserConnection("user-1", conn);
    }
  });
});

describe("ended sessions with the redis adapter", () => {
  it("retries both ended session sets on the user's channel after Redis recovers", async () => {
    vi.useFakeTimers();
    publish
      .mockRejectedValueOnce(new Error("offline"))
      .mockRejectedValueOnce(new Error("offline"));
    await revokeSessionConnections("user-1", ["session-a"]);
    await revokeSessionConnections("user-1", ["session-b"]);
    await vi.advanceTimersByTimeAsync(0);
    expect(publish).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(publish.mock.calls.slice(2)).toEqual(publish.mock.calls.slice(0, 2));
    expect(
      publish.mock.calls.slice(0, 2).map(([channel, raw]) => ({
        channel,
        ...JSON.parse(raw),
      })),
    ).toMatchObject(
      ["session-a", "session-b"].map((id) => ({
        channel: "kaneo:ws-user:user-1:broadcast",
        userId: "user-1",
        message: { type: "SESSIONS_ENDED", sessionIds: [id] },
      })),
    );
  });

  it("closes only the ended session's sockets when another instance ends it", () => {
    const ended = makeFakeWs();
    const kept = makeFakeWs();
    const endedBoard = makeFakeWs();
    const connections = [
      addUserConnection("user-1", ended, "session-a"),
      addUserConnection("user-1", kept, "session-b"),
    ];
    const board = addConnection(
      "project",
      endedBoard,
      "user-1",
      "window",
      "workspace",
      undefined,
      "session-a",
    );
    try {
      emitUserBroadcast({
        userId: "user-1",
        origin: "other-instance",
        message: { type: "SESSIONS_ENDED", sessionIds: ["session-a"] },
      });

      for (const ws of [ended, endedBoard])
        expect(ws.close).toHaveBeenCalledWith(
          SESSION_ENDED_CLOSE_CODE,
          "Session ended",
        );
      expect(kept.close).not.toHaveBeenCalled();
      expect(kept.send).not.toHaveBeenCalled();
    } finally {
      for (const conn of connections) removeUserConnection("user-1", conn);
      removeConnection("project", board);
    }
  });

  it("closes the sockets of sessions that ended while the subscriber was away", async () => {
    sessionRows.mockResolvedValue([{ id: "session-b" }]);
    const ended = makeFakeWs();
    const kept = makeFakeWs();
    const apiKey = makeFakeWs();
    const endedBoard = makeFakeWs();
    const connections = [
      addUserConnection("user-1", ended, "session-a"),
      addUserConnection("user-1", kept, "session-b"),
      addUserConnection("user-1", apiKey),
    ];
    const board = addConnection(
      "project",
      endedBoard,
      "user-1",
      "window",
      "workspace",
      undefined,
      "session-c",
    );
    try {
      subscriber.on.mock.calls.find(([event]) => event === "ready")![1](
        "",
        "",
        "",
      );

      await vi.waitFor(() =>
        expect(ended.close).toHaveBeenCalledWith(
          SESSION_ENDED_CLOSE_CODE,
          "Session ended",
        ),
      );
      expect(endedBoard.close).toHaveBeenCalledWith(
        SESSION_ENDED_CLOSE_CODE,
        "Session ended",
      );
      expect(kept.close).not.toHaveBeenCalled();
      expect(apiKey.close).not.toHaveBeenCalled();
      expect(sessionRows).toHaveBeenCalledOnce();
    } finally {
      for (const conn of connections) removeUserConnection("user-1", conn);
      removeConnection("project", board);
    }
  });
});

describe("revoked API keys with the redis adapter", () => {
  function connectKeySockets() {
    const revoked = makeFakeWs();
    const kept = makeFakeWs();
    const session = makeFakeWs();
    const revokedBoard = makeFakeWs();
    const connections = [
      addUserConnection("user-1", revoked, null, "key-a"),
      addUserConnection("user-1", kept, null, "key-b"),
      addUserConnection("user-1", session, "session-a"),
    ];
    const board = addConnection(
      "project",
      revokedBoard,
      "user-1",
      "window",
      "workspace",
      "key-a",
    );
    return {
      closed: [revoked, revokedBoard],
      open: [kept, session],
      disconnect() {
        for (const conn of connections) removeUserConnection("user-1", conn);
        removeConnection("project", board);
      },
    };
  }

  it("publishes the revoked key IDs to the other instances", async () => {
    await revokeApiKeyConnections("user-1", ["key-a"]);

    await vi.waitFor(() => expect(publish).toHaveBeenCalledOnce());
    expect(JSON.parse(publish.mock.calls[0]?.[1])).toMatchObject({
      userId: "user-1",
      message: { type: "API_KEYS_REVOKED", apiKeyIds: ["key-a"] },
    });
  });

  it("closes only the key's sockets when another instance revokes it", () => {
    const sockets = connectKeySockets();
    try {
      emitUserBroadcast({
        userId: "user-1",
        origin: "other-instance",
        message: { type: "API_KEYS_REVOKED", apiKeyIds: ["key-a"] },
      });

      for (const ws of sockets.closed)
        expect(ws.close).toHaveBeenCalledWith(1008, "API key revoked");
      for (const ws of sockets.open) {
        expect(ws.close).not.toHaveBeenCalled();
        expect(ws.send).not.toHaveBeenCalled();
      }
    } finally {
      sockets.disconnect();
    }
  });

  it("closes the sockets of keys revoked while the subscriber was away", async () => {
    apiKeyRows.mockResolvedValue([{ id: "key-b" }]);
    sessionRows.mockResolvedValue([{ id: "session-a" }]);
    const sockets = connectKeySockets();
    try {
      subscriber.on.mock.calls.find(([event]) => event === "ready")![1](
        "",
        "",
        "",
      );

      await vi.waitFor(() => {
        for (const ws of sockets.closed)
          expect(ws.close).toHaveBeenCalledWith(1008, "API key revoked");
      });
      for (const ws of sockets.open) expect(ws.close).not.toHaveBeenCalled();
      expect(apiKeyRows).toHaveBeenCalledOnce();
    } finally {
      sockets.disconnect();
    }
  });
});

it("resynchronizes healthy browser sockets after the Redis subscriber recovers", async () => {
  const ws = makeFakeWs();
  const conn = addUserConnection("user-1", ws);
  try {
    const ready = subscriber.on.mock.calls.find(
      ([event]) => event === "ready",
    )![1];
    ready("", "", "");
    await vi.waitFor(() =>
      expect(accessSync).toHaveBeenCalledWith("user-1", ws),
    );

    await shutdownWebSocketAdapter();
    accessSync.mockClear();
    ready("", "", "");
    await new Promise((resolve) => setImmediate(resolve));
    expect(accessSync).not.toHaveBeenCalled();
  } finally {
    removeUserConnection("user-1", conn);
  }
});

it("ignores an offline-queued revocation after the member regains access", async () => {
  hasAccess.mockResolvedValue(true);
  const ws = makeFakeWs();
  const projectWs = makeFakeWs();
  const userConnection = addUserConnection("user-1", ws);
  const projectConnection = addConnection(
    "project",
    projectWs,
    "user-1",
    "window",
    "workspace",
  );
  emitUserBroadcast({
    userId: "user-1",
    origin: "other-instance",
    message: { type: "WORKSPACE_ACCESS_REVOKED", workspaceId: "workspace" },
  });
  await vi.waitFor(() =>
    expect(hasAccess).toHaveBeenCalledWith("user-1", "workspace"),
  );
  await Promise.resolve();
  expect(ws.send).not.toHaveBeenCalled();
  expect(projectWs.close).not.toHaveBeenCalled();
  hasAccess.mockResolvedValue(false);
  emitUserBroadcast({
    userId: "user-1",
    origin: "other-instance",
    message: { type: "WORKSPACE_ACCESS_REVOKED", workspaceId: "workspace" },
  });
  await vi.waitFor(() => expect(ws.send).toHaveBeenCalledOnce());
  expect(projectWs.close).toHaveBeenCalledWith(
    1008,
    "Workspace access revoked",
  );
  removeUserConnection("user-1", userConnection);
  removeConnection("project", projectConnection);
});

it.each([true, false])(
  "retries incoming revocation validation without evicting on database errors (restored=%s)",
  async (restored) => {
    vi.useFakeTimers();

    hasAccess.mockRejectedValue(new Error("database unavailable"));
    const ws = makeFakeWs();
    const projectWs = makeFakeWs();
    const userConnection = addUserConnection("user-1", ws);
    const projectConnection = addConnection(
      "project",
      projectWs,
      "user-1",
      "window",
      "workspace",
    );
    try {
      emitUserBroadcast({
        userId: "user-1",
        origin: "other-instance",
        message: { type: "WORKSPACE_ACCESS_REVOKED", workspaceId: "workspace" },
      });
      await vi.advanceTimersByTimeAsync(1000);
      expect(ws.send).not.toHaveBeenCalled();
      expect(projectWs.close).not.toHaveBeenCalled();
      hasAccess.mockResolvedValue(restored);
      await vi.advanceTimersByTimeAsync(2000);
      expect(ws.send).toHaveBeenCalledTimes(restored ? 0 : 1);
      if (!restored)
        expect(projectWs.close).toHaveBeenCalledWith(
          1008,
          "Workspace access revoked",
        );
    } finally {
      removeUserConnection("user-1", userConnection);
      removeConnection("project", projectConnection);
    }
  },
);

it.each([true, false])(
  "validates a delayed archive revocation against current state (archived=%s)",
  async (archived) => {
    vi.useFakeTimers();

    workspaceRows.mockRejectedValue(new Error("database unavailable"));
    const ws = makeFakeWs();
    const boardWs = makeFakeWs();
    const userConnection = addUserConnection("user-1", ws);
    const boardConnection = addConnection(
      "project",
      boardWs,
      "user-1",
      "window",
      "workspace",
    );
    try {
      const revocation = {
        userId: "user-1",
        origin: "other-instance",
        message: {
          type: "WORKSPACE_ACCESS_REVOKED",
          workspaceId: "workspace",
          force: true,
          reason: "archived",
        },
      };
      emitUserBroadcast(revocation);
      await vi.advanceTimersByTimeAsync(1000);
      expect(ws.send).not.toHaveBeenCalled();
      expect(boardWs.close).not.toHaveBeenCalled();

      workspaceRows.mockResolvedValue([
        { archivedAt: archived ? new Date() : null },
      ]);
      await vi.advanceTimersByTimeAsync(2000);
      expect(ws.send).toHaveBeenCalledTimes(archived ? 1 : 0);
      if (archived)
        expect(boardWs.close).toHaveBeenCalledWith(1008, "Workspace archived");
      else {
        // An initial publish queued by Redis must also be ignored after restore.
        emitUserBroadcast(revocation);
        await vi.advanceTimersByTimeAsync(0);
        expect(ws.send).not.toHaveBeenCalled();
        expect(boardWs.close).not.toHaveBeenCalled();
      }
    } finally {
      removeUserConnection("user-1", userConnection);
      removeConnection("project", boardConnection);
    }
  },
);
