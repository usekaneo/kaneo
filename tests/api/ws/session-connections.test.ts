import type { WSContext } from "hono/ws";
import { afterEach, expect, it, vi } from "vite-plus/test";
import {
  addConnection,
  addUserConnection,
  broadcastToUser,
  initializeWebSocketAdapter,
  removeConnection,
  removeUserConnection,
  revokeSessionConnections,
  SESSION_ENDED_CLOSE_CODE,
  shutdownWebSocketAdapter,
} from "../../../apps/api/src/ws/index";

vi.mock("../../../apps/api/src/redis", () => ({
  isRedisConfigured: () => false,
}));

function socket() {
  const ws = { send: vi.fn(), close: vi.fn() };
  return ws as typeof ws & WSContext;
}

afterEach(shutdownWebSocketAdapter);

it("ends only the selected session and delivers notifications to the user's other credentials", async () => {
  await initializeWebSocketAdapter();
  const firstTab = socket();
  const secondTab = socket();
  const phone = socket();
  const apiKey = socket();
  const outsider = socket();
  const endedBoard = socket();
  const phoneBoard = socket();
  const apiKeyBoard = socket();
  const connections = [
    addUserConnection("user-1", firstTab, "session-a"),
    addUserConnection("user-1", secondTab, "session-a"),
    addUserConnection("user-1", phone, "session-b"),
    addUserConnection("user-1", apiKey, null, "key-1"),
  ];
  const foreign = addUserConnection("user-2", outsider, "session-c");
  const boards = [
    addConnection(
      "project",
      endedBoard,
      "user-1",
      "tab",
      "workspace",
      undefined,
      "session-a",
    ),
    addConnection(
      "project",
      phoneBoard,
      "user-1",
      "phone",
      "workspace",
      undefined,
      "session-b",
    ),
    addConnection(
      "project",
      apiKeyBoard,
      "user-1",
      "key",
      "workspace",
      "key-1",
    ),
  ];
  try {
    await revokeSessionConnections("user-1", []);
    expect(firstTab.close).not.toHaveBeenCalled();
    await revokeSessionConnections("user-1", ["session-a"]);
    for (const ws of [firstTab, secondTab, endedBoard]) {
      expect(ws.close).toHaveBeenCalledWith(
        SESSION_ENDED_CLOSE_CODE,
        "Session ended",
      );
    }
    for (const ws of [phone, apiKey, phoneBoard, apiKeyBoard, outsider]) {
      expect(ws.close).not.toHaveBeenCalled();
    }
    const message = { type: "NOTIFICATION_CREATED" };
    broadcastToUser("user-1", message);
    for (const ws of [phone, apiKey]) {
      expect(ws.send).toHaveBeenCalledExactlyOnceWith(JSON.stringify(message));
    }
    for (const ws of [
      firstTab,
      secondTab,
      endedBoard,
      phoneBoard,
      apiKeyBoard,
      outsider,
    ]) {
      expect(ws.send).not.toHaveBeenCalled();
    }
  } finally {
    for (const conn of connections) removeUserConnection("user-1", conn);
    removeUserConnection("user-2", foreign);
    for (const conn of boards) removeConnection("project", conn);
  }
});
