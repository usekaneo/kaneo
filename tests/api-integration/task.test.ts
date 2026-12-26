import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vite-plus/test";
import db, { schema } from "../../apps/api/src/database";
import { createApp } from "../../apps/api/src/index";
import { mockAnonymousSession, mockAuthenticatedSession } from "./helpers/auth";
import { resetTestDatabase } from "./helpers/database";
import {
  insertFixture,
  createProjectFixture,
  createWorkspaceMember,
} from "./helpers/fixtures";
import { readErrorBody } from "./helpers/error-body";
import { createReadSurfaceReader } from "./helpers/read-surface-reader";

describe("API integration: task creation", () => {
  beforeEach(resetTestDatabase);

  function create(projectId: string, fields: object = {}) {
    return createApp().app.request(`/api/task/${projectId}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        title: "Test task",
        description: "",
        priority: "low",
        status: "to-do",
        ...fields,
      }),
    });
  }

  it("rejects unauthenticated task creation requests", async () => {
    const member = await createWorkspaceMember();
    const { project } = await createProjectFixture({
      workspaceId: member.workspace.id,
    });

    mockAnonymousSession();
    const response = await create(project.id);
    expect(response.status).toBe(401);
    expect(await readErrorBody(response)).toMatchObject({
      message: "Unauthorized",
      code: "UNAUTHORIZED",
    });
  });

  it("creates a task with the matching column, trimmed assignee ID, and next number", async () => {
    const member = await createWorkspaceMember();
    const { project, columns } = await createProjectFixture({
      workspaceId: member.workspace.id,
    });

    await db.insert(schema.taskTable).values({
      projectId: project.id,
      userId: member.user.id,
      title: "Existing task",
      description: "Already there",
      status: "to-do",
      columnId: columns.todo.id,
      priority: "medium",
      number: 1,
      position: 1,
    });
    await db
      .update(schema.projectTable)
      .set({ lastTaskNumber: 1 })
      .where(eq(schema.projectTable.id, project.id));

    mockAuthenticatedSession(member.user);
    const response = await create(project.id, {
      title: "Ship integration flow",
      description: "Cover the first create-task path",
      priority: "high",
      userId: `  ${member.user.id}  `,
    });

    expect(response.status).toBe(200);
    const payload = await response.json();
    expect(payload).toMatchObject({
      projectId: project.id,
      title: "Ship integration flow",
      description: "Cover the first create-task path",
      priority: "high",
      status: "to-do",
      userId: member.user.id,
      number: 2,
      position: 2,
      assigneeName: member.user.name,
    });

    const persistedTask = await db.query.taskTable.findFirst({
      where: eq(schema.taskTable.id, payload.id),
    });

    expect(persistedTask).toMatchObject({
      id: payload.id,
      projectId: project.id,
      columnId: columns.todo.id,
      userId: member.user.id,
      title: "Ship integration flow",
      priority: "high",
      status: "to-do",
      number: 2,
      position: 2,
    });
  });

  it("rejects task creation for users outside the project workspace", async () => {
    const member = await createWorkspaceMember();
    const outsiderId = `user-${randomUUID()}`;
    const { project } = await createProjectFixture({
      workspaceId: member.workspace.id,
    });

    const outsider = await insertFixture(schema.userTable, {
      id: outsiderId,
      email: `${outsiderId}@example.com`,
      emailVerified: true,
      name: "Task Outsider",
    });

    mockAuthenticatedSession(outsider);
    const response = await create(project.id, { title: "Forbidden task" });
    expect(response.status).toBe(404);
    expect(await readErrorBody(response)).toMatchObject({
      message: "Project not found",
      code: "NOT_FOUND",
    });

    const persistedTask = await db.query.taskTable.findFirst({
      where: and(
        eq(schema.taskTable.projectId, project.id),
        eq(schema.taskTable.title, "Forbidden task"),
      ),
    });

    expect(persistedTask).toBeUndefined();
  });

  it("creates an unassigned task with parsed dates when optional fields are provided", async () => {
    const member = await createWorkspaceMember();
    const { project, columns } = await createProjectFixture({
      workspaceId: member.workspace.id,
    });

    mockAuthenticatedSession(member.user);
    const response = await create(project.id, {
      status: "in-progress",
      startDate: "2026-04-01T09:00:00.000Z",
      dueDate: "2026-04-05T17:00:00.000Z",
    });

    expect(response.status).toBe(200);
    const payload = await response.json();
    expect(payload).toMatchObject({
      userId: null,
      columnId: columns.inProgress.id,
      startDate: "2026-04-01T09:00:00.000Z",
      dueDate: "2026-04-05T17:00:00.000Z",
    });
    expect(payload.assigneeName).toBeUndefined();

    const persistedTask = await db.query.taskTable.findFirst({
      where: eq(schema.taskTable.id, payload.id),
    });

    expect(persistedTask).toMatchObject({
      id: payload.id,
      userId: null,
      columnId: columns.inProgress.id,
      status: "in-progress",
    });
    expect(persistedTask?.startDate?.toISOString()).toBe(
      "2026-04-01T09:00:00.000Z",
    );
    expect(persistedTask?.dueDate?.toISOString()).toBe(
      "2026-04-05T17:00:00.000Z",
    );
  });

  it("creates a planned task without a column or assignee for a blank user ID", async () => {
    const member = await createWorkspaceMember();
    const { project } = await createProjectFixture({
      workspaceId: member.workspace.id,
    });

    mockAuthenticatedSession(member.user);
    const response = await create(project.id, {
      status: "planned",
      userId: "   ",
    });

    expect(response.status).toBe(200);
    const payload = await response.json();
    expect(payload.assigneeName).toBeUndefined();
    expect(payload).toMatchObject({
      status: "planned",
      userId: null,
      columnId: null,
      position: 1,
    });

    const persistedTask = await db.query.taskTable.findFirst({
      where: eq(schema.taskTable.id, payload.id),
    });

    expect(persistedTask).toMatchObject({
      id: payload.id,
      status: "planned",
      userId: null,
      columnId: null,
      position: 1,
    });
  });

  it("rejects task creation for an assignee that cannot be assigned, without revealing whether the user exists", async () => {
    const member = await createWorkspaceMember();
    const { project } = await createProjectFixture({
      workspaceId: member.workspace.id,
    });
    const missingAssigneeId = `user-${randomUUID()}`;

    mockAuthenticatedSession(member.user);
    const response = await create(project.id, {
      title: "Ghost assignee task",
      userId: missingAssigneeId,
    });

    // A missing user and a non-member both answer 403 with the same message, so
    // the endpoint cannot be used to probe which user ids exist.
    expect(response.status).toBe(403);
    await expect(response.text()).resolves.toContain(
      "Assignee is not a member of this workspace",
    );

    const persistedTask = await db.query.taskTable.findFirst({
      where: and(
        eq(schema.taskTable.projectId, project.id),
        eq(schema.taskTable.title, "Ghost assignee task"),
      ),
    });

    expect(persistedTask).toBeUndefined();
  });
});

describe("partial task updates", () => {
  beforeEach(resetTestDatabase);

  it("retains the column when saving a task in a legacy planned column", async () => {
    const { user, workspace } = await createWorkspaceMember();
    const { project } = await createProjectFixture({
      workspaceId: workspace.id,
    });
    const column = await insertFixture(schema.columnTable, {
      projectId: project.id,
      name: "Planned",
      slug: "planned",
    });
    const task = await insertFixture(schema.taskTable, {
      projectId: project.id,
      title: "Existing planned task",
      status: "planned",
      columnId: column.id,
    });
    mockAuthenticatedSession(user);
    const { app } = createApp();

    const response = await app.request(`/api/task/status/${task.id}`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ status: "planned" }),
    });

    expect(response.status).toBe(200);
    const persisted = await db.query.taskTable.findFirst({
      where: eq(schema.taskTable.id, task.id),
    });
    expect(persisted).toMatchObject({ status: "planned", columnId: column.id });
  });

  it("reschedules a task without reverting fields from another edit", async () => {
    const { user, workspace } = await createReadSurfaceReader("custom-role", {
      project: ["read"],
      task: ["read", "update"],
    });
    const { project, columns } = await createProjectFixture({
      workspaceId: workspace.id,
    });
    const task = await insertFixture(schema.taskTable, {
      projectId: project.id,
      title: "Updated title",
      description: "Recent detail edit",
      userId: user.id,
      priority: "high",
      status: "in-progress",
      columnId: columns.inProgress.id,
      position: 421,
      number: 12,
      startDate: new Date("2030-01-15"),
      dueDate: new Date("2030-01-19"),
    });
    const { app } = createApp();
    const patch = (body: object) =>
      app.request(`/api/task/${task.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });

    expect((await patch({ dueDate: "2030-01-10" })).status).toBe(400);
    const unchanged = await db.query.taskTable.findFirst({
      where: eq(schema.taskTable.id, task.id),
    });
    expect(unchanged?.dueDate).toEqual(new Date("2030-01-19"));

    const response = await patch({ dueDate: "2030-01-18" });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      title: "Updated title",
      description: "Recent detail edit",
      userId: user.id,
      priority: "high",
      startDate: "2030-01-15T00:00:00.000Z",
      dueDate: "2030-01-18T00:00:00.000Z",
    });
    // The new start falls after the current due date. The range only works
    // when both dates are applied together.
    const startDate = "2030-02-03T12:30:00.000Z";
    const dueDate = "2030-02-06T14:45:00.000Z";
    expect(
      (await patch({ startDate: dueDate, dueDate: startDate })).status,
    ).toBe(400);
    expect(
      await db.query.taskTable.findFirst({
        where: eq(schema.taskTable.id, task.id),
      }),
    ).toMatchObject({
      startDate: task.startDate,
      dueDate: new Date("2030-01-18"),
    });
    const moved = await patch({ startDate, dueDate });
    expect(moved.status).toBe(200);
    expect(await moved.json()).toMatchObject({ startDate, dueDate });
    const persisted = await db.query.taskTable.findFirst({
      where: eq(schema.taskTable.id, task.id),
    });
    expect(persisted).toEqual({
      ...task,
      updatedAt: expect.any(Date),
      startDate: new Date(startDate),
      dueDate: new Date(dueDate),
    });
    const cleared = await patch({ startDate: null, dueDate: null });
    expect(cleared.status).toBe(200);
    expect(await cleared.json()).toMatchObject({
      startDate: null,
      dueDate: null,
    });
  });

  it("rejects date-only changes from a workspace viewer", async () => {
    const { user, workspace } = await createWorkspaceMember({ role: "viewer" });
    const { project } = await createProjectFixture({
      workspaceId: workspace.id,
    });
    const task = await insertFixture(schema.taskTable, {
      projectId: project.id,
      title: "Scheduled task",
      startDate: new Date("2030-01-15"),
      dueDate: new Date("2030-01-19"),
    });

    mockAuthenticatedSession(user);
    const { app } = createApp();
    const response = await app.request(`/api/task/${task.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ startDate: "2030-02-03", dueDate: "2030-02-06" }),
    });

    expect(response.status).toBe(403);
    expect(await readErrorBody(response)).toMatchObject({
      code: "MISSING_PERMISSION",
      missingPermissions: ["task:update"],
    });
    expect(
      await db.query.taskTable.findFirst({
        where: eq(schema.taskTable.id, task.id),
      }),
    ).toEqual(task);
  });
});
