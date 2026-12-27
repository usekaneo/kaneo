import { eq } from "drizzle-orm";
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

describe("API integration: labels", () => {
  beforeEach(async () => {
    await resetTestDatabase();
  });

  it("can list just the workspace definitions, including pending deletions", async () => {
    const { user, workspace } = await createWorkspaceMember({ role: "admin" });
    const { workspace: other } = await createWorkspaceMember();
    const { project } = await createProjectFixture({
      workspaceId: workspace.id,
    });
    const task = await insertFixture(schema.taskTable, {
      projectId: project.id,
      title: "Labeled task",
    });
    const shared = { workspaceId: workspace.id, name: "Bug", color: "red" };
    const pending = new Date();
    await db.insert(schema.labelTable).values([
      { ...shared, id: "definition" },
      { ...shared, id: "pending", name: "Old", deletionStartedAt: pending },
      {
        ...shared,
        id: "copy",
        taskId: task.id,
        workspaceLabelId: "definition",
      },
      { ...shared, id: "imported", taskId: task.id, name: "Provider only" },
      { ...shared, id: "foreign", workspaceId: other.id },
    ]);

    mockAuthenticatedSession(user);
    const { app } = createApp();
    const path = `/api/label/workspace/${workspace.id}`;
    const list = async (query: string) => {
      const response = await app.request(path + query);
      expect(response.status).toBe(200);
      const rows = (await response.json()) as {
        id: string;
        taskId: string | null;
      }[];
      return rows.sort((a, b) => a.id.localeCompare(b.id));
    };

    const all = await list("");
    expect(all.map((row) => row.id)).toEqual([
      "copy",
      "definition",
      "imported",
      "pending",
    ]);
    expect(await list("?definitionsOnly=false")).toEqual(all);
    const definitions = await list("?definitionsOnly=true");
    expect(definitions).toEqual(all.filter((row) => row.taskId === null));
    expect(definitions).toMatchObject([
      { id: "definition", deletionStartedAt: null },
      { id: "pending", deletionStartedAt: pending.toISOString() },
    ]);
    expect(
      (await app.request("/api/label/pending", { method: "DELETE" })).status,
    ).toBe(200);
    expect(await list("?definitionsOnly=true")).toEqual([definitions[0]]);
    expect((await app.request(`${path}?definitionsOnly=invalid`)).status).toBe(
      400,
    );
    expect(
      (
        await app.request(
          `/api/label/workspace/${other.id}?definitionsOnly=true`,
        )
      ).status,
    ).toBe(404);
  });

  it("reserves workspace label changes for users with full project access", async () => {
    const { user, workspace } = await createWorkspaceMember({ role: "admin" });
    await db.insert(schema.workspaceMemberAccessTable).values({
      userId: user.id,
      workspaceId: workspace.id,
      projectAccess: "selected",
    });
    const label = await insertFixture(schema.labelTable, {
      workspaceId: workspace.id,
      name: "Shared label",
      color: "#123456",
    });

    mockAuthenticatedSession(user);
    const { app } = createApp();
    const definitions = await app.request(
      `/api/label/workspace/${workspace.id}?definitionsOnly=true`,
    );
    expect(await definitions.json()).toMatchObject([{ id: label.id }]);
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
    const task = await insertFixture(schema.taskTable, {
      projectId: project.id,
      columnId: columns.todo.id,
      status: "to-do",
      title: "Task",
      number: 1,
    });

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

    const outsider = await insertFixture(schema.userTable, {
      id: outsiderId,
      email: `${outsiderId}@example.com`,
      emailVerified: true,
      name: "Label Outsider",
    });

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
});
