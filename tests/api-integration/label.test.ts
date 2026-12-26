import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vite-plus/test";
import db, { schema } from "../../apps/api/src/database";
import { createApp } from "../../apps/api/src/index";
import { mockAnonymousSession, mockAuthenticatedSession } from "./helpers/auth";
import { resetTestDatabase } from "./helpers/database";
import {
  createProjectFixture,
  createWorkspaceMember,
} from "./helpers/fixtures";
import { readErrorBody } from "./helpers/error-body";

describe("API integration: labels", () => {
  beforeEach(async () => {
    await resetTestDatabase();
  });

  it("reserves workspace label changes for users with full project access", async () => {
    const { user, workspace } = await createWorkspaceMember({ role: "admin" });
    await db.insert(schema.workspaceMemberAccessTable).values({
      userId: user.id,
      workspaceId: workspace.id,
      projectAccess: "selected",
    });
    const [label] = await db
      .insert(schema.labelTable)
      .values({
        workspaceId: workspace.id,
        name: "Shared label",
        color: "#123456",
      })
      .returning();

    mockAuthenticatedSession(user);
    const { app } = createApp();
    const path = `/api/label/${label.id}`;
    const update = {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "Renamed label", color: "#123456" }),
    };
    expect((await app.request(path)).status).toBe(200);
    expect((await app.request(path, update)).status).toBe(403);
    expect((await app.request(path, { method: "DELETE" })).status).toBe(403);
    expect(
      await db.query.labelTable.findFirst({
        where: eq(schema.labelTable.id, label.id),
      }),
    ).toMatchObject({ name: label.name, deletionStartedAt: null });

    await db
      .delete(schema.workspaceMemberAccessTable)
      .where(eq(schema.workspaceMemberAccessTable.userId, user.id));
    expect((await app.request(path, update)).status).toBe(200);
    expect((await app.request(path, { method: "DELETE" })).status).toBe(200);
  });

  it("requires task update permission when a label changes a task", async () => {
    const { user, workspace } = await createWorkspaceMember({
      role: "labels-only",
    });
    const { project, columns } = await createProjectFixture({
      workspaceId: workspace.id,
    });
    await db.insert(schema.workspaceRoleTable).values({
      workspaceId: workspace.id,
      role: "labels-only",
      permission: JSON.stringify({ label: ["create", "read", "update"] }),
    });
    const [task] = await db
      .insert(schema.taskTable)
      .values({
        projectId: project.id,
        columnId: columns.todo.id,
        status: "to-do",
        title: "Task",
        number: 1,
      })
      .returning();

    mockAuthenticatedSession(user);
    const { app } = createApp();
    const headers = { "content-type": "application/json" };
    const body = { name: "Bug", color: "#123456", workspaceId: workspace.id };
    const workspaceLabel = await app.request("/api/label", {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    });
    expect(workspaceLabel.status).toBe(200);
    const { id } = (await workspaceLabel.json()) as { id: string };
    expect(
      (
        await app.request("/api/label", {
          method: "POST",
          headers,
          body: JSON.stringify({ ...body, taskId: task.id }),
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await app.request(`/api/label/${id}/task`, {
          method: "PUT",
          headers,
          body: JSON.stringify({ taskId: task.id }),
        })
      ).status,
    ).toBe(403);
    expect(
      await db.query.labelTable.findFirst({
        where: eq(schema.labelTable.taskId, task.id),
      }),
    ).toBeUndefined();
  });

  it("rejects unauthenticated label creation", async () => {
    mockAnonymousSession();
    const { app } = createApp();

    const response = await app.request("/api/label", {
      method: "POST",
      headers: {
        "content-type": "application/json",
      },
      body: JSON.stringify({
        name: "Bug",
        color: "#ff0000",
        workspaceId: "workspace-missing",
      }),
    });

    expect(response.status).toBe(401);
    expect(await readErrorBody(response)).toMatchObject({
      message: "Unauthorized",
      code: "UNAUTHORIZED",
    });
  });

  it("creates a label in a workspace for a member", async () => {
    const member = await createWorkspaceMember();
    mockAuthenticatedSession(member.user);
    const { app } = createApp();

    const response = await app.request("/api/label", {
      method: "POST",
      headers: {
        "content-type": "application/json",
      },
      body: JSON.stringify({
        name: "Bug",
        color: "#ef4444",
        workspaceId: member.workspace.id,
      }),
    });

    expect(response.status).toBe(200);
    const payload =
      (await response.json()) as typeof schema.labelTable.$inferSelect;

    expect(payload).toMatchObject({
      workspaceId: member.workspace.id,
      name: "Bug",
      color: "#ef4444",
    });

    const persisted = await db.query.labelTable.findFirst({
      where: eq(schema.labelTable.id, payload.id),
    });

    expect(persisted).toMatchObject({
      id: payload.id,
      workspaceId: member.workspace.id,
      name: "Bug",
      color: "#ef4444",
    });
  });

  it("rejects label creation for users outside the workspace", async () => {
    const member = await createWorkspaceMember();
    const outsiderId = "user-label-outsider";

    const [outsider] = await db
      .insert(schema.userTable)
      .values({
        id: outsiderId,
        email: `${outsiderId}@example.com`,
        emailVerified: true,
        name: "Label Outsider",
      })
      .returning();

    mockAuthenticatedSession(outsider);
    const { app } = createApp();

    const response = await app.request("/api/label", {
      method: "POST",
      headers: {
        "content-type": "application/json",
      },
      body: JSON.stringify({
        name: "Blocked",
        color: "#6b7280",
        workspaceId: member.workspace.id,
      }),
    });

    expect(response.status).toBe(404);
    expect(await readErrorBody(response)).toMatchObject({
      message: "Workspace not found",
      code: "NOT_FOUND",
    });

    const persisted = await db.query.labelTable.findFirst({
      where: eq(schema.labelTable.name, "Blocked"),
    });

    expect(persisted).toBeUndefined();
  });

  it("deletes a workspace label and its task copies without touching other labels", async () => {
    const member = await createWorkspaceMember();
    const workspaceId = member.workspace.id;
    const { project, columns } = await createProjectFixture({ workspaceId });
    const tasks = await db
      .insert(schema.taskTable)
      .values(
        [1, 2].map((number) => ({
          projectId: project.id,
          userId: member.user.id,
          title: `Task ${number}`,
          status: "to-do",
          columnId: columns.todo.id,
          number,
          position: number,
        })),
      )
      .returning();

    const [bug, feature] = await db
      .insert(schema.labelTable)
      .values([
        { workspaceId, name: "Bug", color: "#ef4444" },
        { workspaceId, name: "Feature", color: "#3b82f6" },
      ])
      .returning();
    await db.insert(schema.labelTable).values(
      tasks.map((task) => ({
        workspaceId,
        workspaceLabelId: bug.id,
        name: bug.name,
        color: bug.color,
        taskId: task.id,
      })),
    );
    const [featureCopy] = await db
      .insert(schema.labelTable)
      .values({
        workspaceId,
        workspaceLabelId: feature.id,
        name: feature.name,
        color: feature.color,
        taskId: tasks[0].id,
      })
      .returning();

    mockAuthenticatedSession(member.user);
    const { app } = createApp();
    const response = await app.request(`/api/label/${bug.id}`, {
      method: "DELETE",
    });
    expect(response.status).toBe(200);

    const remaining = await db.query.labelTable.findMany({
      where: eq(schema.labelTable.workspaceId, workspaceId),
    });
    expect(remaining).toHaveLength(2);
    expect(remaining).toEqual(expect.arrayContaining([feature, featureCopy]));
  });
});
