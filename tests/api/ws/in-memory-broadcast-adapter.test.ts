import { describe, expect, it } from "vite-plus/test";
import type {
  BroadcastMessage,
  UserBroadcast,
} from "../../../apps/api/src/ws/broadcast-adapter";
import { InMemoryBroadcastAdapter } from "../../../apps/api/src/ws/in-memory-broadcast-adapter";

describe("InMemoryBroadcastAdapter", () => {
  it("stops delivering messages after shutdown", async () => {
    const adapter = new InMemoryBroadcastAdapter();
    const received: BroadcastMessage[] = [];

    await adapter.subscribe((msg) => {
      received.push(msg);
    });

    await adapter.shutdown();

    await adapter.publish({
      projectId: "p1",
      message: { type: "TASK_DELETED", projectId: "p1" },
    });

    expect(received).toHaveLength(0);
  });

  it("delivers user-targeted messages to the user handler only", async () => {
    const adapter = new InMemoryBroadcastAdapter();
    const projectMessages: BroadcastMessage[] = [];
    const userMessages: UserBroadcast[] = [];

    await adapter.subscribe((msg) => {
      projectMessages.push(msg);
    });
    await adapter.subscribeToUser((msg) => {
      userMessages.push(msg);
    });

    await adapter.publishToUser({
      userId: "user-1",
      message: { type: "NOTIFICATION_CREATED" },
    });

    expect(userMessages).toEqual([
      { userId: "user-1", message: { type: "NOTIFICATION_CREATED" } },
    ]);
    expect(projectMessages).toHaveLength(0);
  });
});
