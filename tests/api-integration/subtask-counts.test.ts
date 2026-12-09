import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import updateColumn from "../../apps/api/src/column/controllers/update-column";
import db, { schema } from "../../apps/api/src/database";
import { eventContext } from "../../apps/api/src/events";
import { createApp } from "../../apps/api/src/index";
import deleteProject from "../../apps/api/src/project/controllers/delete-project";
import { getPublicProject } from "../../apps/api/src/project/controllers/get-public-project";
import deleteTask from "../../apps/api/src/task/controllers/delete-task";
import getTasks from "../../apps/api/src/task/controllers/get-tasks";
import moveTask from "../../apps/api/src/task/controllers/move-task";
import bulkUpdateTasks from "../../apps/api/src/task/controllers/bulk-update-tasks";
import updateTaskStatus from "../../apps/api/src/task/controllers/update-task-status";
import * as subtaskParents from "../../apps/api/src/task/get-subtask-parent-projects";
import getTaskRelations from "../../apps/api/src/task-relation/controllers/get-task-relations";
import {
  addConnection,
  initializeWebSocketAdapter,
  removeConnection,
  shutdownWebSocketAdapter,
} from "../../apps/api/src/ws";
import { mockAuthenticatedSession } from "./helpers/auth";
import { resetTestDatabase } from "./helpers/database";
import {
  createProjectFixture,
  createWorkspaceMember,
} from "./helpers/fixtures";

async function addTask(projectId: string, status = "to-do") {
  const [task] = await db
    .insert(schema.taskTable)
    .values({
      projectId,
      title: "Task",
      status,
      number: null,
    })
    .returning();
  return task;
}

async function relate(
  sourceTaskId: string,
  targetTaskId: string,
  relationType = "subtask",
) {
  const [relation] = await db
    .insert(schema.taskRelationTable)
    .values({
      sourceTaskId,
      targetTaskId,
      relationType,
    })
    .returning();
  return relation;
}

async function countsFor(projectId: string, taskId: string) {
  const { data } = await getTasks(projectId);
  return [
    ...data.columns.flatMap((c) => c.tasks),
    ...data.plannedTasks,
    ...data.archivedTasks,
  ].find((task) => task.id === taskId)?.subtaskCounts;
}

describe("API integration: subtask counters", () => {
  beforeEach(resetTestDatabase);

  it("counts direct children across filters and pagination, excluding other relations and incoming parents", async () => {
    const member = await createWorkspaceMember();
    const { project } = await createProjectFixture({
      workspaceId: member.workspace.id,
    });
    const parent = await addTask(project.id);
    const child = await addTask(project.id, "done");
    const grandchild = await addTask(project.id, "done");
    const other = await addTask(project.id, "in-progress");
    await relate(parent.id, child.id);
    await relate(child.id, grandchild.id);
    await relate(parent.id, other.id, "blocks");
    await relate(other.id, parent.id);
    await db
      .update(schema.taskTable)
      .set({ description: "- [x] Checklist\n- [ ] Checklist" })
      .where(eq(schema.taskTable.id, parent.id));

    mockAuthenticatedSession(member.user);
    const { app } = createApp();
    const response = await app.request(
      `/api/task/tasks/${project.id}?status=to-do&limit=1&page=1`,
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    const tasks = body.data.columns.flatMap(
      (column: { tasks: unknown[] }) => column.tasks,
    );
    expect(tasks).toHaveLength(1);
    expect(tasks[0]).toMatchObject({
      id: parent.id,
      subtaskCounts: { completed: 1, total: 1 },
    });
  });

  it("uses the child's final columns across projects and includes planned and archived children", async () => {
    const member = await createWorkspaceMember();
    const { project } = await createProjectFixture({
      workspaceId: member.workspace.id,
    });
    const other = await createProjectFixture({
      workspaceId: member.workspace.id,
    });
    await db
      .update(schema.columnTable)
      .set({ isFinal: false })
      .where(eq(schema.columnTable.id, other.columns.done.id));
    await db.insert(schema.columnTable).values({
      projectId: other.project.id,
      name: "Shipped",
      slug: "shipped",
      isFinal: true,
    });
    const parent = await addTask(project.id, "planned");
    for (const status of ["shipped", "done", "planned", "archived"]) {
      const child = await addTask(other.project.id, status);
      await relate(parent.id, child.id);
    }
    expect(await countsFor(project.id, parent.id)).toEqual({
      completed: 1,
      total: 4,
    });
    const relations = await getTaskRelations(
      parent.id,
      member.workspace.id,
      member.user.id,
    );
    expect(
      relations.filter((relation) => relation.targetTask?.isCompleted),
    ).toHaveLength(1);
    expect(
      relations.find((relation) => relation.targetTask?.isCompleted)?.targetTask
        ?.status,
    ).toBe("shipped");
    await db
      .update(schema.taskTable)
      .set({ status: "archived" })
      .where(eq(schema.taskTable.id, parent.id));
    expect(await countsFor(project.id, parent.id)).toEqual({
      completed: 1,
      total: 4,
    });
  });

  it("preserves completion for subtasks archived from final columns without affecting non-final archives or other relations", async () => {
    const member = await createWorkspaceMember();
    const { project } = await createProjectFixture({
      workspaceId: member.workspace.id,
    });
    const parent = await addTask(project.id);
    const doneChild = await addTask(project.id, "done");
    const openChild = await addTask(project.id, "to-do");
    await relate(parent.id, doneChild.id, "subtask");
    await relate(parent.id, openChild.id, "subtask");
    await relate(parent.id, doneChild.id, "blocks");

    await updateTaskStatus({
      id: doneChild.id,
      status: "archived",
      currentUserId: member.user.id,
    });
    await updateTaskStatus({
      id: openChild.id,
      status: "archived",
      currentUserId: member.user.id,
    });

    expect(await countsFor(project.id, parent.id)).toEqual({
      completed: 1,
      total: 2,
    });

    const relations = await getTaskRelations(
      parent.id,
      member.workspace.id,
      member.user.id,
    );
    const doneSubtaskRel = relations.find(
      (r) => r.relationType === "subtask" && r.targetTaskId === doneChild.id,
    );
    const openSubtaskRel = relations.find(
      (r) => r.relationType === "subtask" && r.targetTaskId === openChild.id,
    );
    const blocksRel = relations.find(
      (r) => r.relationType === "blocks" && r.targetTaskId === doneChild.id,
    );
    expect(doneSubtaskRel?.targetTask?.isCompleted).toBe(true);
    expect(openSubtaskRel?.targetTask?.isCompleted).toBe(false);
    expect(blocksRel?.targetTask?.isCompleted).toBe(false);

    await updateTaskStatus({
      id: doneChild.id,
      status: "to-do",
      currentUserId: member.user.id,
    });
    expect(await countsFor(project.id, parent.id)).toEqual({
      completed: 0,
      total: 2,
    });
  });

  it("returns zero for empty tasks and reflects completion, reopening, unlinking, and deletion", async () => {
    const member = await createWorkspaceMember();
    const { project } = await createProjectFixture({
      workspaceId: member.workspace.id,
    });
    expect(
      (await getTasks(project.id)).data.columns.every(
        (c) => c.tasks.length === 0,
      ),
    ).toBe(true);
    const parent = await addTask(project.id);
    const child = await addTask(project.id);
    expect(await countsFor(project.id, parent.id)).toEqual({
      completed: 0,
      total: 0,
    });
    const relation = await relate(parent.id, child.id);
    expect(await countsFor(project.id, parent.id)).toEqual({
      completed: 0,
      total: 1,
    });
    await updateTaskStatus({
      id: child.id,
      status: "done",
      currentUserId: member.user.id,
    });
    expect(await countsFor(project.id, parent.id)).toEqual({
      completed: 1,
      total: 1,
    });
    await updateTaskStatus({
      id: child.id,
      status: "to-do",
      currentUserId: member.user.id,
    });
    expect(await countsFor(project.id, parent.id)).toEqual({
      completed: 0,
      total: 1,
    });
    await db
      .delete(schema.taskRelationTable)
      .where(eq(schema.taskRelationTable.id, relation.id));
    expect(await countsFor(project.id, parent.id)).toEqual({
      completed: 0,
      total: 0,
    });
    await relate(parent.id, child.id);
    await deleteTask(child.id, member.user.id);
    expect(await countsFor(project.id, parent.id)).toEqual({
      completed: 0,
      total: 0,
    });
  });

  it("excludes cross-workspace relations and private-project counts on public boards", async () => {
    const member = await createWorkspaceMember();
    const stranger = await createWorkspaceMember();
    const { project } = await createProjectFixture({
      workspaceId: member.workspace.id,
    });
    const privateProject = await createProjectFixture({
      workspaceId: member.workspace.id,
    });
    const foreignProject = await createProjectFixture({
      workspaceId: stranger.workspace.id,
    });
    await db
      .update(schema.projectTable)
      .set({ isPublic: true })
      .where(eq(schema.projectTable.id, project.id));
    const parent = await addTask(project.id);
    const publicChild = await addTask(project.id, "done");
    const privateChild = await addTask(privateProject.project.id, "done");
    const foreignChild = await addTask(foreignProject.project.id, "done");
    await relate(parent.id, publicChild.id);
    await relate(parent.id, privateChild.id);
    // Simulate a legacy malformed relation; it must not cross the workspace boundary.
    await relate(parent.id, foreignChild.id);
    expect(await countsFor(project.id, parent.id)).toEqual({
      completed: 2,
      total: 2,
    });
    const publicBoard = await getPublicProject(project.id);
    expect(
      publicBoard.columns
        .flatMap((c) => c.tasks)
        .find((t) => t.id === parent.id)?.subtaskCounts,
    ).toEqual({ completed: 1, total: 1 });
  });
  it("refreshes a parent board when a child in another project is completed or deleted", async () => {
    const member = await createWorkspaceMember();
    const parentProject = await createProjectFixture({
      workspaceId: member.workspace.id,
    });
    const childProject = await createProjectFixture({
      workspaceId: member.workspace.id,
    });
    const parent = await addTask(parentProject.project.id);
    const child = await addTask(childProject.project.id);
    await relate(parent.id, child.id);
    await initializeWebSocketAdapter();
    const send = vi.fn();
    const connection = addConnection(
      parentProject.project.id,
      { send } as never,
      member.user.id,
      "other-window",
      member.workspace.id,
    );
    try {
      await eventContext.run({ initiatorId: "other-window" }, () =>
        updateTaskStatus({
          id: child.id,
          status: "done",
          currentUserId: member.user.id,
        }),
      );
      await vi.waitFor(() => expect(send).toHaveBeenCalled());
      expect(JSON.parse(send.mock.calls[0][0])).toEqual({
        type: "TASK_RELATION_UPDATED",
        projectId: parentProject.project.id,
        taskId: "",
      });
      send.mockClear();
      await eventContext.run({ initiatorId: "other-window" }, () =>
        deleteTask(child.id, member.user.id),
      );
      await vi.waitFor(() => expect(send).toHaveBeenCalled());
      expect(JSON.parse(send.mock.calls[0][0])).toEqual({
        type: "TASK_RELATION_UPDATED",
        projectId: parentProject.project.id,
        taskId: "",
      });
    } finally {
      removeConnection(parentProject.project.id, connection);
      await shutdownWebSocketAdapter();
    }
  });
  it("refreshes parent boards when a child's column is marked final or reopened", async () => {
    const member = await createWorkspaceMember();
    const parentProject = await createProjectFixture({
      workspaceId: member.workspace.id,
    });
    const childProject = await createProjectFixture({
      workspaceId: member.workspace.id,
    });
    const parent = await addTask(parentProject.project.id);
    const child = await addTask(childProject.project.id, "done");
    await relate(parent.id, child.id);
    await initializeWebSocketAdapter();
    const send = vi.fn();
    const connection = addConnection(
      parentProject.project.id,
      { send } as never,
      member.user.id,
      "same-window",
      member.workspace.id,
    );
    try {
      for (const isFinal of [false, true]) {
        send.mockClear();
        await eventContext.run({ initiatorId: "same-window" }, () =>
          updateColumn(childProject.columns.done.id, { isFinal }),
        );
        await vi.waitFor(() => expect(send).toHaveBeenCalled());
        expect(JSON.parse(send.mock.calls[0][0])).toEqual({
          type: "TASK_RELATION_UPDATED",
          projectId: parentProject.project.id,
          taskId: "",
        });
        expect(await countsFor(parentProject.project.id, parent.id)).toEqual({
          completed: isFinal ? 1 : 0,
          total: 1,
        });
      }
    } finally {
      removeConnection(parentProject.project.id, connection);
      await shutdownWebSocketAdapter();
    }
  });

  it.each(["delete", "updateStatus"])(
    "batches parent refreshes when the bulk API performs %s",
    async (operation) => {
      const member = await createWorkspaceMember({ role: "owner" });
      const parentProject = await createProjectFixture({
        workspaceId: member.workspace.id,
      });
      const childProject = await createProjectFixture({
        workspaceId: member.workspace.id,
      });
      const parent = await addTask(parentProject.project.id);
      const child = await addTask(childProject.project.id);
      const secondChild = await addTask(childProject.project.id);
      await relate(parent.id, child.id);
      await relate(parent.id, secondChild.id);
      await initializeWebSocketAdapter();
      const send = vi.fn();
      const connection = addConnection(
        parentProject.project.id,
        { send } as never,
        member.user.id,
        "other-window",
        member.workspace.id,
      );
      const parentLookup = vi.spyOn(subtaskParents, "getSubtaskParentProjects");
      try {
        mockAuthenticatedSession(member.user);
        const { app } = createApp();
        const response = await app.request("/api/task/bulk", {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            taskIds: [child.id, secondChild.id],
            operation,
            value: operation === "updateStatus" ? "done" : undefined,
          }),
        });
        expect(response.status).toBe(200);
        await vi.waitFor(() => expect(send).toHaveBeenCalled());
        expect(JSON.parse(send.mock.calls[0][0])).toEqual({
          type: "TASK_RELATION_UPDATED",
          projectId: parentProject.project.id,
          taskId: "",
        });
        expect(await countsFor(parentProject.project.id, parent.id)).toEqual({
          completed: operation === "updateStatus" ? 2 : 0,
          total: operation === "updateStatus" ? 2 : 0,
        });
        expect(parentLookup).toHaveBeenCalledTimes(1);
        expect(parentLookup.mock.calls[0][0].toSorted()).toEqual(
          [child.id, secondChild.id].toSorted(),
        );
      } finally {
        parentLookup.mockRestore();
        removeConnection(parentProject.project.id, connection);
        await shutdownWebSocketAdapter();
      }
    },
  );
  it("refreshes surviving parent boards when a child project is deleted", async () => {
    const member = await createWorkspaceMember();
    const parentProject = await createProjectFixture({
      workspaceId: member.workspace.id,
    });
    const childProject = await createProjectFixture({
      workspaceId: member.workspace.id,
    });
    const parent = await addTask(parentProject.project.id);
    const child = await addTask(childProject.project.id, "done");
    await relate(parent.id, child.id);
    expect(await countsFor(parentProject.project.id, parent.id)).toEqual({
      completed: 1,
      total: 1,
    });
    await initializeWebSocketAdapter();
    const send = vi.fn();
    const connection = addConnection(
      parentProject.project.id,
      { send } as never,
      member.user.id,
      "same-window",
      member.workspace.id,
    );
    try {
      await eventContext.run({ initiatorId: "same-window" }, () =>
        deleteProject(childProject.project.id, member.workspace.id),
      );
      await vi.waitFor(() => expect(send).toHaveBeenCalled());
      expect(JSON.parse(send.mock.calls[0][0])).toEqual({
        type: "TASK_RELATION_UPDATED",
        projectId: parentProject.project.id,
        taskId: "",
      });
      expect(await countsFor(parentProject.project.id, parent.id)).toEqual({
        completed: 0,
        total: 0,
      });
    } finally {
      removeConnection(parentProject.project.id, connection);
      await shutdownWebSocketAdapter();
    }
  });
});

describe("subtask counter mutation paths", () => {
  beforeEach(resetTestDatabase);
  it.each([false, true])(
    "refreshes a parent after moving a child into a nonfinal workflow (sameSource=%s)",
    async (sameSource) => {
      const member = await createWorkspaceMember();
      const parentProject = await createProjectFixture({
        workspaceId: member.workspace.id,
      });
      const source = sameSource
        ? parentProject
        : await createProjectFixture({
            workspaceId: member.workspace.id,
          });
      const destination = await createProjectFixture({
        workspaceId: member.workspace.id,
      });
      await db
        .update(schema.columnTable)
        .set({ isFinal: false })
        .where(eq(schema.columnTable.id, destination.columns.done.id));
      const parent = await addTask(parentProject.project.id);
      const child = await addTask(source.project.id, "done");
      await relate(parent.id, child.id);
      expect(await countsFor(parentProject.project.id, parent.id)).toEqual({
        completed: 1,
        total: 1,
      });
      await initializeWebSocketAdapter();
      const send = vi.fn();
      const connection = addConnection(
        parentProject.project.id,
        { send } as never,
        member.user.id,
        "same-window",
        member.workspace.id,
      );
      try {
        await eventContext.run({ initiatorId: "same-window" }, () =>
          moveTask({
            taskId: child.id,
            destinationProjectId: destination.project.id,
            currentUserId: member.user.id,
          }),
        );
        await vi.waitFor(() => expect(send).toHaveBeenCalled());
        expect(JSON.parse(send.mock.calls[0][0])).toEqual({
          type: "TASK_RELATION_UPDATED",
          projectId: parentProject.project.id,
          taskId: "",
        });
        expect(await countsFor(parentProject.project.id, parent.id)).toEqual({
          completed: 0,
          total: 1,
        });
      } finally {
        removeConnection(parentProject.project.id, connection);
        await shutdownWebSocketAdapter();
      }
    },
  );
  it("refreshes same-project parents in other windows after child deletion", async () => {
    const member = await createWorkspaceMember();
    const { project } = await createProjectFixture({
      workspaceId: member.workspace.id,
    });
    const parent = await addTask(project.id);
    const child = await addTask(project.id, "done");
    await relate(parent.id, child.id);
    await initializeWebSocketAdapter();
    const send = vi.fn();
    const connection = addConnection(
      project.id,
      { send } as never,
      member.user.id,
      "viewer",
      member.workspace.id,
    );
    try {
      await eventContext.run({ initiatorId: "editor" }, () =>
        deleteTask(child.id, member.user.id),
      );
      await vi.waitFor(() => expect(send).toHaveBeenCalled());
      expect(await countsFor(project.id, parent.id)).toEqual({
        completed: 0,
        total: 0,
      });
    } finally {
      removeConnection(project.id, connection);
      await shutdownWebSocketAdapter();
    }
  });
});

it("returns bounded board refresh descriptions and current parent progress", async () => {
  await resetTestDatabase();
  const member = await createWorkspaceMember();
  const { project } = await createProjectFixture({
    workspaceId: member.workspace.id,
  });
  const parent = await addTask(project.id);
  const child = await addTask(project.id, "done");
  await relate(parent.id, child.id);
  await db
    .update(schema.taskTable)
    .set({ description: "😀".repeat(20000) })
    .where(eq(schema.taskTable.id, child.id));
  mockAuthenticatedSession(member.user);
  const response = await createApp().app.request(
    `/api/task/${child.id}?view=board`,
  );
  expect(response.status).toBe(200);
  const body = await response.json();
  expect(body).toMatchObject({
    description: null,
    descriptionDeferred: true,
    subtaskCounts: { completed: 0, total: 0 },
    parentSubtaskCounts: [{ taskId: parent.id, completed: 1, total: 1 }],
  });
  expect(body).not.toHaveProperty("workspaceId");
});

it("preserves completion only for subtasks archived from a final column and scopes it to subtask targets", async () => {
  await resetTestDatabase();
  const member = await createWorkspaceMember();
  const { project } = await createProjectFixture({
    workspaceId: member.workspace.id,
  });
  const parent = await addTask(project.id);
  const doneChild = await addTask(project.id, "done");
  const openChild = await addTask(project.id, "to-do");
  const blockedDoneTask = await addTask(project.id, "done");
  await relate(parent.id, doneChild.id, "subtask");
  await relate(parent.id, openChild.id, "subtask");
  await relate(parent.id, blockedDoneTask.id, "blocks");

  // Archive both subtasks and the blocked task from their respective columns.
  await updateTaskStatus({
    id: doneChild.id,
    status: "archived",
    currentUserId: member.user.id,
  });
  await updateTaskStatus({
    id: openChild.id,
    status: "archived",
    currentUserId: member.user.id,
  });
  await bulkUpdateTasks({
    taskIds: [blockedDoneTask.id],
    operation: "updateStatus",
    value: "archived",
    workspaceId: member.workspace.id,
    userId: member.user.id,
  });

  // Only the subtask archived from "done" counts as completed.
  const [parentOnBoard] = (
    await getTasks(project.id)
  ).data.archivedTasks.filter((t) => t.id === parent.id);
  expect(parentOnBoard).toBeUndefined();
  const { data: board } = await getTasks(project.id);
  const parentRow = board.columns
    .flatMap((c) => c.tasks)
    .find((t) => t.id === parent.id);
  expect(parentRow?.subtaskCounts).toEqual({ completed: 1, total: 2 });

  // Relation endpoint: archived-aware completion applies only to subtask targets.
  const relations = await getTaskRelations(
    parent.id,
    member.workspace.id,
    member.user.id,
  );
  const doneSubtaskRel = relations.find((r) => r.targetTaskId === doneChild.id);
  const openSubtaskRel = relations.find((r) => r.targetTaskId === openChild.id);
  const blocksRel = relations.find(
    (r) => r.targetTaskId === blockedDoneTask.id,
  );
  expect(doneSubtaskRel?.targetTask?.isCompleted).toBe(true);
  expect(openSubtaskRel?.targetTask?.isCompleted).toBe(false);
  expect(blocksRel?.targetTask?.isCompleted).toBe(false);

  // Reopening the checked archived subtask clears its archived-completion flag.
  await updateTaskStatus({
    id: doneChild.id,
    status: "to-do",
    currentUserId: member.user.id,
  });
  const afterReopen = await getTasks(project.id);
  const parentAfterReopen = afterReopen.data.columns
    .flatMap((c) => c.tasks)
    .find((t) => t.id === parent.id);
  expect(parentAfterReopen?.subtaskCounts).toEqual({ completed: 0, total: 2 });
});
