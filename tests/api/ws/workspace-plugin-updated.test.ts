import type { WSContext } from "hono/ws";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { eventContext, publishEvent } from "../../../apps/api/src/events";
import {
  addUserConnection,
  initializeWebSocketAdapter,
  removeUserConnection,
  shutdownWebSocketAdapter,
} from "../../../apps/api/src/ws";

vi.mock("../../../apps/api/src/redis", () => ({
  isRedisConfigured: () => false,
}));
vi.mock("../../../apps/api/src/ws/list-workspace-recipient-ids", () => ({
  listWorkspaceRecipientIds: async (workspaceId: string) =>
    workspaceId === "workspace-1" ? ["member-1", "member-2"] : [],
}));

afterEach(shutdownWebSocketAdapter);

it("sends workspace plugin updates to every member including the initiator and nobody else", async () => {
  await initializeWebSocketAdapter();
  const member = vi.fn();
  const otherMember = vi.fn();
  const outsider = vi.fn();
  const connections = [
    [
      "member-1",
      addUserConnection("member-1", { send: member } as unknown as WSContext),
    ],
    [
      "member-2",
      addUserConnection("member-2", {
        send: otherMember,
      } as unknown as WSContext),
    ],
    [
      "outsider",
      addUserConnection("outsider", { send: outsider } as unknown as WSContext),
    ],
  ] as const;
  try {
    const data = {
      workspaceId: "workspace-1",
      pluginId: "progress",
      enabled: false,
    };
    await eventContext.run({ initiatorId: "member-1" }, () =>
      publishEvent("workspace_plugin.updated", data, { waitForHandlers: true }),
    );
    for (const send of [member, otherMember]) {
      expect(send).toHaveBeenCalledOnce();
      expect(JSON.parse(send.mock.calls[0]?.[0])).toEqual({
        type: "WORKSPACE_PLUGIN_UPDATED",
        ...data,
      });
    }
    expect(outsider).not.toHaveBeenCalled();
  } finally {
    for (const [userId, connection] of connections)
      removeUserConnection(userId, connection);
  }
});
