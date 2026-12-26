import { expect, it, vi } from "vite-plus/test";
import { InMemoryBroadcastAdapter } from "../../../apps/api/src/ws/in-memory-broadcast-adapter";

it("keeps user broadcasts separate and detaches both handlers at shutdown", async () => {
  const adapter = new InMemoryBroadcastAdapter();
  const project = vi.fn();
  const user = vi.fn();
  await adapter.subscribe(project);
  await adapter.subscribeToUser(user);
  const notification = {
    userId: "user-1",
    message: { type: "NOTIFICATION_CREATED" },
  };
  await adapter.publishToUser(notification);
  expect(user).toHaveBeenCalledExactlyOnceWith(notification);
  expect(project).not.toHaveBeenCalled();

  await adapter.shutdown();
  await adapter.publish({
    projectId: "p1",
    message: { type: "TASK_DELETED", projectId: "p1" },
  });
  await adapter.publishToUser(notification);
  expect(project).not.toHaveBeenCalled();
  expect(user).toHaveBeenCalledOnce();
});
