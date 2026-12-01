import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import db, { schema } from "../../apps/api/src/database";
import { eventWorkspaces } from "../../apps/api/src/plugin-host/events/event-workspaces";
import { mapInternalEvent } from "../../apps/api/src/plugin-host/events/map-internal-event";
import bulkUpdateTasks from "../../apps/api/src/task/controllers/bulk-update-tasks";
import { resetTestDatabase } from "./helpers/database";
import {
  createProjectFixture,
  createWorkspaceMember,
} from "./helpers/fixtures";

const publish = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock("../../apps/api/src/events", () => ({ publishEvent: publish }));

beforeEach(async () => {
  await resetTestDatabase();
  vi.clearAllMocks();
});

describe("bulk task event snapshots", () => {
  it("preserves each task's old status, title and assignee for reopening and notifications", async () => {
    const { user, workspace } = await createWorkspaceMember();
    const { project } = await createProjectFixture({
      workspaceId: workspace.id,
    });
    const tasks = await db
      .insert(schema.taskTable)
      .values([
        {
          projectId: project.id,
          title: "Completed",
          status: "done",
          userId: user.id,
          number: 1,
        },
        { projectId: project.id, title: "Queued", status: "to-do", number: 2 },
      ])
      .returning();
    await bulkUpdateTasks({
      taskIds: tasks.map((task) => task.id),
      operation: "updateStatus",
      value: "in-progress",
      userId: user.id,
    });
    for (const task of tasks) {
      expect(publish).toHaveBeenCalledWith(
        "task.status_changed",
        expect.objectContaining({
          taskId: task.id,
          projectId: project.id,
          oldStatus: task.status,
          newStatus: "in-progress",
          title: task.title,
          assigneeId: task.userId,
        }),
      );
    }
    expect(await db.query.taskTable.findMany()).toEqual(
      expect.arrayContaining(
        tasks.map((task) =>
          expect.objectContaining({ id: task.id, status: "in-progress" }),
        ),
      ),
    );
  });

  it("preserves differing old priorities and titles in a single bulk operation", async () => {
    const { user, workspace } = await createWorkspaceMember();
    const { project } = await createProjectFixture({
      workspaceId: workspace.id,
    });
    const tasks = await db
      .insert(schema.taskTable)
      .values([
        { projectId: project.id, title: "Low", priority: "low", number: 1 },
        { projectId: project.id, title: "High", priority: "high", number: 2 },
      ])
      .returning();
    await bulkUpdateTasks({
      taskIds: tasks.map((task) => task.id),
      operation: "updatePriority",
      value: "medium",
      userId: user.id,
    });
    for (const task of tasks) {
      expect(publish).toHaveBeenCalledWith(
        "task.priority_changed",
        expect.objectContaining({
          taskId: task.id,
          oldPriority: task.priority,
          newPriority: "medium",
          title: task.title,
        }),
      );
    }
  });
  it("publishes bulk label changes in a shape the plugin bridge delivers", async () => {
    const { user, workspace } = await createWorkspaceMember();
    const { project } = await createProjectFixture({
      workspaceId: workspace.id,
    });
    const tasks = await db
      .insert(schema.taskTable)
      .values([
        { projectId: project.id, title: "First", number: 1 },
        { projectId: project.id, title: "Second", number: 2 },
      ])
      .returning();
    const [label] = await db
      .insert(schema.labelTable)
      .values({ name: "epic", color: "#000000", workspaceId: workspace.id })
      .returning();
    const taskIds = tasks.map((task) => task.id);

    const delivered = (internalName: string) =>
      (publish.mock.calls as unknown as [string, unknown][])
        .filter(([name]) => name === internalName)
        .map(([name, data]) => {
          const event = mapInternalEvent(name, data);
          return {
            event,
            workspaces: event ? eventWorkspaces(event, data) : null,
          };
        });

    await bulkUpdateTasks({
      taskIds,
      operation: "addLabel",
      value: label.id,
      userId: user.id,
    });
    const added = delivered("task.label_assigned");
    expect(added).toHaveLength(2);
    for (const taskId of taskIds) {
      expect(added).toContainEqual({
        event: expect.objectContaining({
          type: "task.label_added",
          taskId,
          name: "epic",
          labelId: expect.any(String),
        }),
        workspaces: expect.objectContaining({ workspaceId: workspace.id }),
      });
    }

    await bulkUpdateTasks({
      taskIds,
      operation: "removeLabel",
      value: label.id,
      userId: user.id,
    });
    const removed = delivered("task.label_unassigned");
    expect(removed).toHaveLength(2);
    for (const taskId of taskIds) {
      expect(removed).toContainEqual({
        event: expect.objectContaining({
          type: "task.label_removed",
          taskId,
          name: "epic",
        }),
        workspaces: expect.objectContaining({ workspaceId: workspace.id }),
      });
    }
  });
});
