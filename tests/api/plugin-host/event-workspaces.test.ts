import { describe, expect, it } from "vite-plus/test";
import { eventWorkspaces } from "../../../apps/api/src/plugin-host/events/event-workspaces";

describe("eventWorkspaces", () => {
  it("drops task events without a recorded workspace", () => {
    expect(
      eventWorkspaces({
        type: "task.deleted",
        projectId: "project-1",
        taskId: "task-1",
        actorId: null,
        title: "Gone",
      }),
    ).toBeNull();
  });
});
