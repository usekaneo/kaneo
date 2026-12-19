import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import updateColumn from "../../apps/api/src/column/controllers/update-column";
import db, { schema } from "../../apps/api/src/database";
import { eventContext, publishEvent } from "../../apps/api/src/events";
import { createApp } from "../../apps/api/src/index";
import deleteProject from "../../apps/api/src/project/controllers/delete-project";
import { getPublicProject } from "../../apps/api/src/project/controllers/get-public-project";
import bulkUpdateTasks from "../../apps/api/src/task/controllers/bulk-update-tasks";
import deleteTask from "../../apps/api/src/task/controllers/delete-task";
import getTask from "../../apps/api/src/task/controllers/get-task";
import getTasks from "../../apps/api/src/task/controllers/get-tasks";
import moveTask from "../../apps/api/src/task/controllers/move-task";
import reorderTasks from "../../apps/api/src/task/controllers/reorder-tasks";
import updateTaskStatus from "../../apps/api/src/task/controllers/update-task-status";
import * as subtaskParents from "../../apps/api/src/task/get-subtask-parent-projects";
import getTaskRelations from "../../apps/api/src/task-relation/controllers/get-task-relations";
import {
  addConnection,
  broadcastToProject,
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

  it("keeps an archived child's own final state only on the subtask side of a relation", async () => {
    const { workspace, user } = await createWorkspaceMember();
    const { project } = await createProjectFixture({
      workspaceId: workspace.id,
    });
    const other = await createProjectFixture({ workspaceId: workspace.id });
    const [shipped] = await db
      .insert(schema.columnTable)
      .values({
        projectId: other.project.id,
        slug: "shipped",
        name: "Shipped",
        isFinal: true,
      })
      .returning();
    const parent = await addTask(project.id);
    const done = await addTask(other.project.id, "shipped");
    const open = await addTask(other.project.id);
    await relate(parent.id, done.id);
    await relate(parent.id, open.id);
    await relate(parent.id, done.id, "blocks");
    await relate(done.id, open.id);
    for (const id of [done.id, open.id, done.id]) {
      await updateTaskStatus({
        id,
        status: "archived",
        currentUserId: user.id,
      });
    }
    await db
      .delete(schema.columnTable)
      .where(eq(schema.columnTable.id, shipped.id));

    expect(await countsFor(project.id, parent.id)).toEqual({
      completed: 1,
      total: 2,
    });
    const relations = await getTaskRelations(done.id, workspace.id, user.id);
    const child = relations.find(
      (r) => r.relationType === "subtask" && r.targetTaskId === done.id,
    );
    expect(child?.targetTask).toMatchObject({
      status: "archived",
      isCompleted: true,
    });
    expect(child?.targetTask).not.toHaveProperty("completedBeforeArchive");
    expect(
      relations.find((r) => r.relationType === "blocks")?.targetTask
        ?.isCompleted,
    ).toBe(false);
    const asParent = relations.find((r) => r.sourceTaskId === done.id);
    expect(asParent?.sourceTask?.isCompleted).toBe(false);
    expect(asParent?.targetTask?.isCompleted).toBe(false);

    await updateTaskStatus({
      id: done.id,
      status: "to-do",
      currentUserId: user.id,
    });
    expect(await countsFor(project.id, parent.id)).toEqual({
      completed: 0,
      total: 2,
    });
    await updateTaskStatus({
      id: done.id,
      status: "archived",
      currentUserId: user.id,
    });
    expect(await countsFor(project.id, parent.id)).toEqual({
      completed: 0,
      total: 2,
    });
  });

  it("keeps the archived completion snapshot through PATCH edits and resets it on reopening", async () => {
    const { workspace, user } = await createWorkspaceMember();
    const { project } = await createProjectFixture({
      workspaceId: workspace.id,
    });
    const parent = await addTask(project.id);
    const child = await addTask(project.id, "done");
    await relate(parent.id, child.id);
    mockAuthenticatedSession(user);
    const { app } = createApp();
    async function patch(changes: { status?: string; title?: string }) {
      const response = await app.request(`/api/task/${child.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(changes),
      });
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject(changes);
      return countsFor(project.id, parent.id);
    }

    expect(await patch({ status: "archived" })).toEqual({
      completed: 1,
      total: 1,
    });
    expect(await patch({ title: "Archived child" })).toEqual({
      completed: 1,
      total: 1,
    });
    expect(await patch({ status: "to-do" })).toEqual({
      completed: 0,
      total: 1,
    });
    expect(await patch({ status: "archived" })).toEqual({
      completed: 0,
      total: 1,
    });
  });

  it("uses the child's column ID for duplicate slugs and never guesses that an ambiguous legacy child was completed", async () => {
    const { workspace, user } = await createWorkspaceMember();
    const { project, columns } = await createProjectFixture({
      workspaceId: workspace.id,
    });
    const [open] = await db
      .insert(schema.columnTable)
      .values({
        projectId: project.id,
        slug: columns.done.slug,
        name: "Open duplicate",
        isFinal: false,
      })
      .returning();
    const parent = await addTask(project.id);
    const children = await db
      .insert(schema.taskTable)
      .values(
        [columns.done.id, open.id, null].map((columnId) => ({
          projectId: project.id,
          title: "Duplicate slug",
          status: columns.done.slug,
          number: null,
          columnId,
        })),
      )
      .returning();
    for (const child of children) await relate(parent.id, child.id);
    const progress = async () => {
      const relations = await getTaskRelations(
        parent.id,
        workspace.id,
        user.id,
      );
      return children.map(
        (child) =>
          relations.find((rel) => rel.targetTaskId === child.id)?.targetTask
            ?.isCompleted,
      );
    };
    const active = await progress();
    await bulkUpdateTasks({
      taskIds: children.map((child) => child.id),
      operation: "updateStatus",
      value: "archived",
      userId: user.id,
    });
    expect(await progress()).toEqual([true, false, false]);
    expect(active).toEqual([true, false, false]);
    expect(await countsFor(project.id, parent.id)).toEqual({
      completed: 1,
      total: 3,
    });
  });

  it("preserves mixed bulk and reorder progress on the public board and card refresh", async () => {
    const { workspace, user } = await createWorkspaceMember();
    const { project } = await createProjectFixture({
      workspaceId: workspace.id,
    });
    await db
      .update(schema.projectTable)
      .set({ isPublic: true })
      .where(eq(schema.projectTable.id, project.id));
    const parent = await addTask(project.id);
    const done = await addTask(project.id, "done");
    const open = await addTask(project.id, "planned");
    const reordered = await addTask(project.id, "done");
    const unknown = await addTask(project.id, "archived");
    for (const task of [done, open, reordered, unknown])
      await relate(parent.id, task.id);
    await bulkUpdateTasks({
      taskIds: [done.id, open.id, unknown.id],
      operation: "updateStatus",
      value: "archived",
      userId: user.id,
    });
    await reorderTasks(
      project.id,
      [{ id: reordered.id, position: 100, status: "archived" }],
      user.id,
    );
    expect(await getTask(done.id, true, user.id)).toMatchObject({
      parentSubtaskCounts: [{ taskId: parent.id, completed: 2, total: 4 }],
    });
    const board = await getPublicProject(project.id);
    expect(
      board.columns.flatMap((c) => c.tasks).find((t) => t.id === parent.id)
        ?.subtaskCounts,
    ).toEqual({ completed: 2, total: 4 });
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

it("returns only accessible parents on authenticated board card refreshes", async () => {
  await resetTestDatabase();
  const member = await createWorkspaceMember();
  const visible = await createProjectFixture({
    workspaceId: member.workspace.id,
  });
  const hidden = await createProjectFixture({
    workspaceId: member.workspace.id,
  });
  const child = await addTask(visible.project.id);
  const allowedParent = await addTask(visible.project.id);
  const hiddenParent = await addTask(hidden.project.id);
  await relate(allowedParent.id, child.id);
  await relate(hiddenParent.id, child.id);
  await db.insert(schema.workspaceMemberAccessTable).values({
    workspaceId: member.workspace.id,
    userId: member.user.id,
    projectAccess: "selected",
  });
  await db.insert(schema.workspaceMemberProjectTable).values({
    workspaceId: member.workspace.id,
    userId: member.user.id,
    projectId: visible.project.id,
  });
  mockAuthenticatedSession(member.user);
  const response = await createApp().app.request(
    `/api/task/${child.id}?view=board`,
  );
  expect(response.status).toBe(200);
  expect((await response.json()).subtaskParents).toEqual([
    {
      id: allowedParent.id,
      title: allowedParent.title,
      projectId: visible.project.id,
    },
  ]);
  expect(await getTask(child.id, true)).not.toHaveProperty("subtaskParents");
});

it("sends a targeted child update when a parent title changes", async () => {
  await resetTestDatabase();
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
    childProject.project.id,
    { send } as never,
    member.user.id,
    "viewer",
    member.workspace.id,
  );
  try {
    await publishEvent(
      "task.title_changed",
      {
        taskId: parent.id,
        projectId: parentProject.project.id,
        workspaceId: member.workspace.id,
      },
      { waitForHandlers: true },
    );
    await vi.waitFor(() => expect(send).toHaveBeenCalled());
    expect(JSON.parse(send.mock.calls[0][0])).toEqual({
      type: "TASK_UPDATED",
      projectId: childProject.project.id,
      taskId: child.id,
      parentIndicatorOnly: true,
    });
  } finally {
    removeConnection(childProject.project.id, connection);
    await shutdownWebSocketAdapter();
  }
});

it("refreshes surviving children when parents are deleted in bulk", async () => {
  await resetTestDatabase();
  const member = await createWorkspaceMember({ role: "owner" });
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
    childProject.project.id,
    { send } as never,
    member.user.id,
    "viewer",
    member.workspace.id,
  );
  try {
    mockAuthenticatedSession(member.user);
    const response = await createApp().app.request("/api/task/bulk", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ taskIds: [parent.id], operation: "delete" }),
    });
    expect(response.status).toBe(200);
    await vi.waitFor(() => expect(send).toHaveBeenCalled());
    expect(JSON.parse(send.mock.calls[0][0])).toEqual({
      type: "TASK_UPDATED",
      projectId: childProject.project.id,
      taskId: child.id,
      parentIndicatorOnly: true,
    });
    expect(
      (await getTask(child.id, true, member.user.id)).subtaskParents,
    ).toEqual([]);
  } finally {
    removeConnection(childProject.project.id, connection);
    await shutdownWebSocketAdapter();
  }
});

it("keeps a child update and its parent indicator refresh in the same broadcast batch", async () => {
  await resetTestDatabase();
  const member = await createWorkspaceMember();
  const { project } = await createProjectFixture({
    workspaceId: member.workspace.id,
  });
  const child = await addTask(project.id);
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
    broadcastToProject(project.id, {
      type: "TASK_UPDATED",
      projectId: project.id,
      taskId: child.id,
    });
    broadcastToProject(project.id, {
      type: "TASK_UPDATED",
      projectId: project.id,
      taskId: child.id,
      parentIndicatorOnly: true,
    });
    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(2));
    const messages = send.mock.calls.map(([message]) => JSON.parse(message));
    expect(messages).toEqual(
      expect.arrayContaining([
        { type: "TASK_UPDATED", projectId: project.id, taskId: child.id },
        {
          type: "TASK_UPDATED",
          projectId: project.id,
          taskId: child.id,
          parentIndicatorOnly: true,
        },
      ]),
    );
  } finally {
    removeConnection(project.id, connection);
    await shutdownWebSocketAdapter();
  }
});
