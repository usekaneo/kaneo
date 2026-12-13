import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import db, { getDatabase, schema } from "../../apps/api/src/database";
import { createApp } from "../../apps/api/src/index";
import { createRestrictedWorkspace } from "./helpers/project-access/create-restricted-workspace";
import { mockAuthenticatedSession } from "./helpers/auth";
import { resetTestDatabase } from "./helpers/database";
import {
  createProjectFixture,
  createWorkspaceMember,
} from "./helpers/fixtures";

describe("API integration: task comments", () => {
  beforeEach(async () => {
    await resetTestDatabase();
  });

  it.each([
    { api: "activity", method: "PUT" },
    { api: "activity", method: "DELETE" },
    { api: "comment", method: "PUT" },
    { api: "comment", method: "DELETE" },
  ])(
    "rejects $api $method after a move outside the author's project access",
    async ({ api, method }) => {
      const { restricted, alphaTask, beta } = await createRestrictedWorkspace();
      const [comment] = await db
        .insert(schema.activityTable)
        .values({
          taskId: alphaTask.id,
          type: "comment",
          userId: restricted.id,
          content: "unchanged",
        })
        .returning();
      mockAuthenticatedSession(restricted);
      const { app } = createApp();
      const transaction = db.transaction.bind(db);
      const move = vi
        .spyOn(getDatabase(), "transaction")
        .mockImplementationOnce(async (apply, config) => {
          await db
            .update(schema.taskTable)
            .set({
              projectId: beta.id,
              columnId: null,
              number: 2,
            })
            .where(eq(schema.taskTable.id, alphaTask.id));
          return transaction(apply, config);
        });
      try {
        const url =
          api === "activity"
            ? "/api/activity/comment"
            : `/api/comment/${comment.id}`;
        const body =
          api === "activity"
            ? { activityId: comment.id, comment: "updated" }
            : method === "PUT"
              ? { content: "updated" }
              : undefined;
        const response = await app.request(url, {
          method,
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        });
        expect(move).toHaveBeenCalled();
        expect(response.status).toBe(403);
        expect(
          await db.query.activityTable.findFirst({
            where: eq(schema.activityTable.id, comment.id),
          }),
        ).toEqual(comment);
      } finally {
        move.mockRestore();
      }
    },
  );

  it("shares comments between the activity UI and comment API", async () => {
    const member = await createWorkspaceMember();
    const { project, columns } = await createProjectFixture({
      workspaceId: member.workspace.id,
    });
    const [task] = await db
      .insert(schema.taskTable)
      .values({
        projectId: project.id,
        title: "Shared comments",
        status: "to-do",
        columnId: columns.todo.id,
        priority: "medium",
        number: 1,
        position: 1,
      })
      .returning();

    mockAuthenticatedSession(member.user);
    const { app } = createApp();

    const formattedComment =
      "First paragraph\n\n\n\n- List item\n\n\n\nAfter list";
    const uiResponse = await app.request("/api/activity/comment", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ taskId: task.id, comment: formattedComment }),
    });
    expect(uiResponse.status).toBe(200);

    const commentApiResponse = await app.request(`/api/comment/${task.id}`);
    expect(commentApiResponse.status).toBe(200);
    await expect(commentApiResponse.json()).resolves.toEqual([
      expect.objectContaining({
        content: formattedComment,
        taskId: task.id,
      }),
    ]);

    const mcpResponse = await app.request(`/api/comment/${task.id}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ content: "Created through MCP" }),
    });
    expect(mcpResponse.status).toBe(200);

    const activityResponse = await app.request(`/api/activity/${task.id}`);
    expect(activityResponse.status).toBe(200);
    const activities = (await activityResponse.json()) as Array<{
      content: string;
      type: string;
    }>;
    expect(activities).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          content: formattedComment,
          type: "comment",
        }),
        expect.objectContaining({
          content: "Created through MCP",
          type: "comment",
        }),
      ]),
    );

    const storedComments = await db
      .select()
      .from(schema.activityTable)
      .where(
        and(
          eq(schema.activityTable.taskId, task.id),
          eq(schema.activityTable.type, "comment"),
        ),
      );
    expect(storedComments).toHaveLength(2);

    const legacyComments = await db
      .select()
      .from(schema.commentTable)
      .where(eq(schema.commentTable.taskId, task.id));
    expect(legacyComments).toHaveLength(0);
  });

  it.each([
    { length: 10_000, status: 200 },
    { length: 10_001, status: 400 },
  ])(
    "returns $status when creating a $length-character comment",
    async ({ length, status }) => {
      const member = await createWorkspaceMember();
      const { project, columns } = await createProjectFixture({
        workspaceId: member.workspace.id,
      });
      const [task] = await db
        .insert(schema.taskTable)
        .values({
          projectId: project.id,
          title: "Comment length limit",
          status: "to-do",
          columnId: columns.todo.id,
          priority: "medium",
          number: 1,
          position: 1,
        })
        .returning();

      mockAuthenticatedSession(member.user);
      const { app } = createApp();

      const comment = "x".repeat(length);
      const response = await app.request("/api/activity/comment", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ taskId: task.id, comment }),
      });

      expect(response.status).toBe(status);
    },
  );

  it.each([
    { length: 10_000, status: 200 },
    { length: 10_001, status: 400 },
  ])(
    "returns $status when updating a $length-character comment",
    async ({ length, status }) => {
      const member = await createWorkspaceMember();
      const { project, columns } = await createProjectFixture({
        workspaceId: member.workspace.id,
      });
      const [task] = await db
        .insert(schema.taskTable)
        .values({
          projectId: project.id,
          title: "Comment length limit",
          status: "to-do",
          columnId: columns.todo.id,
          priority: "medium",
          number: 1,
          position: 1,
        })
        .returning();
      mockAuthenticatedSession(member.user);
      const { app } = createApp();
      const createResponse = await app.request("/api/activity/comment", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ taskId: task.id, comment: "Short comment" }),
      });
      expect(createResponse.status).toBe(200);
      const createdComment = (await createResponse.json()) as { id: string };
      const comment = "x".repeat(length);

      const response = await app.request("/api/activity/comment", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          activityId: createdComment.id,
          comment,
        }),
      });

      expect(response.status).toBe(status);
    },
  );

  it("rejects comments through the generic activity endpoint", async () => {
    const member = await createWorkspaceMember();
    const { project, columns } = await createProjectFixture({
      workspaceId: member.workspace.id,
    });
    const [task] = await db
      .insert(schema.taskTable)
      .values({
        projectId: project.id,
        title: "Generic comment activity",
        status: "to-do",
        columnId: columns.todo.id,
        priority: "medium",
        number: 1,
        position: 1,
      })
      .returning();
    mockAuthenticatedSession(member.user);
    const { app } = createApp();

    const response = await app.request("/api/activity/create", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        taskId: task.id,
        userId: member.user.id,
        message: "Comment through generic endpoint",
        type: "comment",
      }),
    });

    expect(response.status).toBe(400);
    expect(response.headers.get("content-type")).toContain("application/json");
    expect(await response.json()).toEqual({
      message: "Use the comment endpoint to create comments",
      code: "BAD_REQUEST",
    });
  });

  it("records an external author for an authorized workspace administrator", async () => {
    const member = await createWorkspaceMember({ role: "admin" });
    const { project, columns } = await createProjectFixture({
      workspaceId: member.workspace.id,
    });
    const [task] = await db
      .insert(schema.taskTable)
      .values({
        projectId: project.id,
        title: "Imported",
        status: "to-do",
        columnId: columns.todo.id,
        priority: "medium",
        number: 1,
        position: 1,
      })
      .returning();

    mockAuthenticatedSession(member.user);
    const { app } = createApp();

    const attributed = await app.request(`/api/comment/${task.id}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        content: "From PLANKA",
        externalUserName: "Sam",
        externalSource: "planka",
      }),
    });
    expect(attributed.status).toBe(200);

    const [row] = await db
      .select()
      .from(schema.activityTable)
      .where(eq(schema.activityTable.taskId, task.id));
    expect(row?.externalUserName).toBe("Sam");
    expect(row?.externalSource).toBe("planka");
  });

  it("ignores an external name with no source, so it cannot look like a real user", async () => {
    const member = await createWorkspaceMember();
    const { project, columns } = await createProjectFixture({
      workspaceId: member.workspace.id,
    });
    const [task] = await db
      .insert(schema.taskTable)
      .values({
        projectId: project.id,
        title: "Unattributed",
        status: "to-do",
        columnId: columns.todo.id,
        priority: "medium",
        number: 1,
        position: 1,
      })
      .returning();

    mockAuthenticatedSession(member.user);
    const { app } = createApp();

    await app.request(`/api/comment/${task.id}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ content: "Nice try", externalUserName: "Andrej" }),
    });

    const [row] = await db
      .select()
      .from(schema.activityTable)
      .where(eq(schema.activityTable.taskId, task.id));
    expect(row?.externalUserName).toBeNull();
  });

  it("rejects an unknown external source", async () => {
    const member = await createWorkspaceMember();
    const { project, columns } = await createProjectFixture({
      workspaceId: member.workspace.id,
    });
    const [task] = await db
      .insert(schema.taskTable)
      .values({
        projectId: project.id,
        title: "Bad source",
        status: "to-do",
        columnId: columns.todo.id,
        priority: "medium",
        number: 1,
        position: 1,
      })
      .returning();

    mockAuthenticatedSession(member.user);
    const { app } = createApp();

    const response = await app.request(`/api/comment/${task.id}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        content: "Spoof",
        externalUserName: "Andrej",
        externalSource: "definitely-real",
      }),
    });

    expect(response.status).toBeGreaterThanOrEqual(400);
  });
});
