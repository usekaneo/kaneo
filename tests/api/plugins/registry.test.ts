import { inspect } from "node:util";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { publishEvent } from "../../../apps/api/src/events";
import {
  initializeEventSubscriptions,
  registerPlugin,
} from "../../../apps/api/src/plugins/registry";

const integrations = vi.hoisted(() => vi.fn());
vi.mock("../../../apps/api/src/database", () => ({
  default: { query: { integrationTable: { findMany: integrations } } },
}));
vi.mock("../../../apps/api/src/plugins/sync/reconcile", () => ({
  reconcileTaskSync: vi.fn(),
  reconcileProjectSync: vi.fn(),
}));

afterEach(() => {
  vi.restoreAllMocks();
});

it("isolates malformed configs and handler errors while skipping the origin", async () => {
  const logged = vi.spyOn(console, "error").mockImplementation(() => {});
  const receive = vi.fn().mockRejectedValueOnce(new Error("private message"));
  registerPlugin({
    name: "Test",
    type: "test",
    onTaskStatusChanged: receive,
    validateConfig: async () => ({ valid: true }),
  });
  initializeEventSubscriptions();
  initializeEventSubscriptions();
  integrations.mockResolvedValue(
    ["source", "broken", "throws", "last"].map((id) => ({
      id,
      projectId: "project",
      type: "test",
      config: id === "broken" ? "private config" : "{}",
    })),
  );
  const event = {
    projectId: "project",
    sourceIntegrationId: "source",
    taskId: "task",
    userId: null,
    oldStatus: "todo",
    newStatus: "done",
    title: "Complete",
  };
  await publishEvent(
    "task.status_changed",
    { ...event, workspaceId: "private workspace" },
    { waitForHandlers: true },
  );
  expect(integrations).toHaveBeenCalledOnce();
  expect(receive.mock.calls).toEqual(
    ["throws", "last"].map((integrationId) => [
      event,
      { integrationId, projectId: "project", config: {} },
    ]),
  );
  expect(logged).toHaveBeenCalledTimes(2);
  expect(inspect(logged.mock.calls, { depth: null })).not.toContain("private");
});
