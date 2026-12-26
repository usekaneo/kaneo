import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vite-plus/test";
import db, { schema } from "../../apps/api/src/database";
import { createApp } from "../../apps/api/src/index";
import { mockAuthenticatedSession } from "./helpers/auth";
import { resetTestDatabase } from "./helpers/database";
import {
  createProjectFixture,
  createWorkspaceMember,
} from "./helpers/fixtures";
import { createTaskFixture } from "./helpers/project-access/create-task-fixture";
import { projectAccessApi } from "./helpers/project-access/project-access-api";

beforeEach(resetTestDatabase);

async function assignedTask() {
  const { user, workspace } = await createWorkspaceMember({ role: "owner" });
  const project = await createProjectFixture({ workspaceId: workspace.id });
  const task = await createTaskFixture(project, "Seeded", user.id);
  mockAuthenticatedSession(user);
  return { task, user, request: projectAccessApi() };
}

async function storedAssignee(taskId: string) {
  const [task] = await db
    .select({ userId: schema.taskTable.userId })
    .from(schema.taskTable)
    .where(eq(schema.taskTable.id, taskId));
  return task?.userId;
}

describe("github integration routes are workspace scoped", () => {
  it("refuses to list repositories for a member without manage_settings", async () => {
    const { user, workspace } = await createWorkspaceMember({ role: "member" });
    const { project } = await createProjectFixture({
      workspaceId: workspace.id,
    });

    mockAuthenticatedSession(user);
    const { app } = createApp();

    const response = await app.request(
      `/api/github-integration/repositories/${project.id}`,
    );

    expect(response.status).toBe(403);
  });

  it("refuses to verify an installation for a member without manage_settings", async () => {
    const { user, workspace } = await createWorkspaceMember({ role: "member" });
    const { project } = await createProjectFixture({
      workspaceId: workspace.id,
    });

    mockAuthenticatedSession(user);
    const { app } = createApp();

    const response = await app.request("/api/github-integration/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        projectId: project.id,
        repositoryOwner: "usekaneo",
        repositoryName: "kaneo",
      }),
    });

    expect(response.status).toBe(403);
  });

  it("refuses to list repositories for a project in another workspace", async () => {
    const outsider = await createWorkspaceMember({ role: "owner" });
    const other = await createWorkspaceMember({ role: "owner" });
    const { project } = await createProjectFixture({
      workspaceId: other.workspace.id,
    });

    mockAuthenticatedSession(outsider.user);
    const { app } = createApp();

    const response = await app.request(
      `/api/github-integration/repositories/${project.id}`,
    );

    expect(response.status).toBe(404);
    expect(await response.text()).toContain("Project not found");
  });
});

describe("public project route", () => {
  it("refuses a project that is not public", async () => {
    const { workspace } = await createWorkspaceMember();
    const { project } = await createProjectFixture({
      workspaceId: workspace.id,
    });

    const { app } = createApp();
    const response = await app.request(`/api/public-project/${project.id}`);

    expect(response.status).toBe(403);
    expect(await response.text()).not.toContain(project.name);
  });
});

describe("task assignees stay inside the workspace", () => {
  it("refuses to create a task assigned to a non-member", async () => {
    const { user, workspace } = await createWorkspaceMember({ role: "owner" });
    const outsider = await createWorkspaceMember({ role: "owner" });
    const { project } = await createProjectFixture({
      workspaceId: workspace.id,
    });

    mockAuthenticatedSession(user);
    const { app } = createApp();

    const response = await app.request(`/api/task/${project.id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Cross-workspace assignment",
        description: "",
        priority: "low",
        status: "to-do",
        userId: outsider.user.id,
      }),
    });

    expect(response.status).toBe(403);
    expect(
      await db.query.taskTable.findFirst({
        where: eq(schema.taskTable.projectId, project.id),
      }),
    ).toBeUndefined();
  });

  it("refuses to reassign an existing task to a non-member", async () => {
    const { user, task, request } = await assignedTask();
    const outsider = await createWorkspaceMember();
    const response = await request(`/task/assignee/${task.id}`, {
      method: "PUT",
      body: { userId: outsider.user.id },
    });

    expect(response.status).toBe(403);
    expect(await storedAssignee(task.id)).toBe(user.id);
  });

  it("refuses a non-member through the task update endpoint", async () => {
    const { user, task, request } = await assignedTask();
    const outsider = await createWorkspaceMember();
    const response = await request(`/task/${task.id}`, {
      method: "PUT",
      body: {
        title: task.title,
        status: task.status,
        projectId: task.projectId,
        description: "",
        priority: "low",
        position: 1,
        userId: outsider.user.id,
      },
    });

    expect(response.status).toBe(403);
    expect(await storedAssignee(task.id)).toBe(user.id);
  });

  it("refuses a non-member through the bulk assignee operation", async () => {
    const { user, task, request } = await assignedTask();
    const outsider = await createWorkspaceMember();
    const response = await request("/task/bulk", {
      method: "PATCH",
      body: {
        taskIds: [task.id],
        operation: "updateAssignee",
        value: outsider.user.id,
      },
    });

    expect(response.status).toBe(403);
    expect(await storedAssignee(task.id)).toBe(user.id);
  });

  it("imports only the task with a valid assignee", async () => {
    const { user, workspace } = await createWorkspaceMember({ role: "owner" });
    const outsider = await createWorkspaceMember();
    const { project } = await createProjectFixture({
      workspaceId: workspace.id,
    });

    mockAuthenticatedSession(user);
    const response = await projectAccessApi()(`/task/import/${project.id}`, {
      method: "POST",
      body: {
        tasks: [
          {
            title: "Good",
            status: "to-do",
            priority: "low",
            userId: `  ${user.id}  `,
          },
          {
            title: "Bad",
            status: "to-do",
            priority: "low",
            userId: outsider.user.id,
          },
        ],
      },
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      results: { successful: 1, failed: 1 },
    });
    const stored = await db
      .select({
        title: schema.taskTable.title,
        userId: schema.taskTable.userId,
      })
      .from(schema.taskTable)
      .where(eq(schema.taskTable.projectId, project.id));
    expect(stored).toEqual([{ title: "Good", userId: user.id }]);
  });

  it("treats a whitespace-only assignee as an unassignment", async () => {
    const { task, request } = await assignedTask();
    const response = await request(`/task/assignee/${task.id}`, {
      method: "PUT",
      body: { userId: "   " },
    });

    expect(response.status).toBe(200);
    expect(await storedAssignee(task.id)).toBeNull();
  });
});

it("credits the session user for activity even with a supplied userId", async () => {
  const { user, task, request } = await assignedTask();
  const impersonated = await createWorkspaceMember();
  const response = await request("/activity/create", {
    method: "POST",
    body: {
      taskId: task.id,
      userId: impersonated.user.id,
      message: `note-${randomUUID()}`,
      type: "created",
    },
  });
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ userId: user.id });
});
