import { eq, sql } from "drizzle-orm";
import { Client } from "pg";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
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

  describe("creating a label for a task", () => {
    async function createTask(workspaceId: string) {
      const { project, columns } = await createProjectFixture({ workspaceId });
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
      return task;
    }

    async function fixture(role?: string) {
      const member = await createWorkspaceMember({ role });
      const task = await createTask(member.workspace.id);
      mockAuthenticatedSession(member.user);
      const { app } = createApp();
      const createLabel = (body: {
        name: string;
        color: string;
        taskId: string;
      }) =>
        app.request("/api/label", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ ...body, workspaceId: member.workspace.id }),
        });
      const workspaceLabels = () =>
        db.query.labelTable.findMany({
          where: eq(schema.labelTable.workspaceId, member.workspace.id),
        });
      return { member, task, app, createLabel, workspaceLabels };
    }

    it("also adds the label to the workspace labels", async () => {
      const { task, createLabel, workspaceLabels } = await fixture();

      const response = await createLabel({
        name: "Bug",
        color: "#ef4444",
        taskId: task.id,
      });

      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({
        name: "Bug",
        color: "#ef4444",
        taskId: task.id,
      });
      const labels = await workspaceLabels();
      expect(labels).toHaveLength(2);
      expect(labels).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            name: "Bug",
            color: "#ef4444",
            taskId: null,
          }),
          expect.objectContaining({
            name: "Bug",
            color: "#ef4444",
            taskId: task.id,
          }),
        ]),
      );
    });

    it("gives the task the color of an existing workspace label", async () => {
      const { member, task, createLabel, workspaceLabels } = await fixture();
      const [workspaceLabel] = await db
        .insert(schema.labelTable)
        .values({
          workspaceId: member.workspace.id,
          name: "Bug",
          color: "#123456",
        })
        .returning();

      const response = await createLabel({
        name: "Bug",
        color: "#ef4444",
        taskId: task.id,
      });

      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({
        name: "Bug",
        color: "#123456",
        taskId: task.id,
      });
      const labels = await workspaceLabels();
      expect(labels).toHaveLength(2);
      expect(labels).toContainEqual(workspaceLabel);
    });

    it("adds no workspace label when the task is in another workspace", async () => {
      const { createLabel, workspaceLabels } = await fixture();
      const otherMember = await createWorkspaceMember();
      const otherTask = await createTask(otherMember.workspace.id);

      const response = await createLabel({
        name: "Bug",
        color: "#ef4444",
        taskId: otherTask.id,
      });

      expect(response.status).toBe(404);
      expect(await workspaceLabels()).toEqual([]);
    });

    it("keeps the task label in step with a workspace label edited at the same time", async () => {
      const { member, task, app, createLabel, workspaceLabels } =
        await fixture("admin");
      const [workspaceLabel] = await db
        .insert(schema.labelTable)
        .values({
          workspaceId: member.workspace.id,
          name: "Bug",
          color: "#123456",
        })
        .returning();
      const control = new Client({
        connectionString: process.env.DATABASE_URL,
      });
      await control.connect();
      await control.query("BEGIN");
      await control.query("SELECT pg_advisory_xact_lock(2342, 1)");
      let gateHeld = true;
      let creating: Promise<Response> | undefined;
      let updating: Promise<Response> | undefined;
      await db.execute(sql`CREATE FUNCTION pause_task_label_insert() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN PERFORM pg_advisory_xact_lock(2342, 1); RETURN NEW; END $$`);
      await db.execute(sql`CREATE TRIGGER aaa_pause_task_label_insert BEFORE INSERT ON label
        FOR EACH ROW WHEN (NEW.task_id IS NOT NULL) EXECUTE FUNCTION pause_task_label_insert()`);
      try {
        creating = createLabel({
          name: "Bug",
          color: "#ef4444",
          taskId: task.id,
        });
        await vi.waitFor(async () => {
          await control.query("SELECT pg_stat_clear_snapshot()");
          const waiting = await control.query(
            "SELECT 1 FROM pg_stat_activity WHERE wait_event = 'advisory' AND query LIKE 'insert into \"label\"%'",
          );
          expect(waiting.rowCount).toBe(1);
        });
        let updated = false;
        updating = app
          .request(`/api/label/${workspaceLabel.id}`, {
            method: "PUT",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ name: "Bug", color: "#22c55e" }),
          })
          .finally(() => {
            updated = true;
          });
        await vi.waitFor(async () => {
          if (updated) return;
          await control.query("SELECT pg_stat_clear_snapshot()");
          const waiting = await control.query(
            "SELECT 1 FROM pg_stat_activity WHERE wait_event_type = 'Lock' AND query LIKE 'update \"label\"%'",
          );
          expect(waiting.rowCount).toBe(1);
        });
        await control.query("COMMIT");
        gateHeld = false;

        const [created, edited] = await Promise.all([creating, updating]);
        expect(created.status).toBe(200);
        expect(edited.status).toBe(200);
        const labels = await workspaceLabels();
        expect(
          labels.map(({ taskId, name, color }) => ({ taskId, name, color })),
        ).toEqual(
          expect.arrayContaining([
            { taskId: null, name: "Bug", color: "#22c55e" },
            { taskId: task.id, name: "Bug", color: "#22c55e" },
          ]),
        );
        expect(labels).toHaveLength(2);
      } finally {
        if (gateHeld) await control.query("ROLLBACK");
        await Promise.allSettled([creating, updating]);
        await db.execute(
          sql`DROP TRIGGER aaa_pause_task_label_insert ON label`,
        );
        await db.execute(sql`DROP FUNCTION pause_task_label_insert()`);
        await control.end();
      }
    });
  });

  describe("deletion cascade", () => {
    it("deletes task-level copies when a workspace label is deleted", async () => {
      const member = await createWorkspaceMember();
      const { project, columns } = await createProjectFixture({
        workspaceId: member.workspace.id,
      });

      // Create two tasks to assign labels to
      const [taskA] = await db
        .insert(schema.taskTable)
        .values({
          projectId: project.id,
          userId: member.user.id,
          title: "Task A",
          status: "to-do",
          columnId: columns.todo.id,
          priority: "medium",
          number: 1,
          position: 1,
        })
        .returning();

      const [taskB] = await db
        .insert(schema.taskTable)
        .values({
          projectId: project.id,
          userId: member.user.id,
          title: "Task B",
          status: "to-do",
          columnId: columns.todo.id,
          priority: "medium",
          number: 2,
          position: 2,
        })
        .returning();

      // Create a workspace-level label
      const [workspaceLabel] = await db
        .insert(schema.labelTable)
        .values({
          name: "Bug",
          color: "#ef4444",
          workspaceId: member.workspace.id,
          taskId: null,
        })
        .returning();

      // Create task-level copies (simulating assigning the label to tasks)
      const [_taskLabelA] = await db
        .insert(schema.labelTable)
        .values({
          name: "Bug",
          color: "#ef4444",
          workspaceId: member.workspace.id,
          taskId: taskA.id,
        })
        .returning();

      const [_taskLabelB] = await db
        .insert(schema.labelTable)
        .values({
          name: "Bug",
          color: "#ef4444",
          workspaceId: member.workspace.id,
          taskId: taskB.id,
        })
        .returning();

      // Verify all three labels exist
      const before = await db.query.labelTable.findMany({
        where: eq(schema.labelTable.workspaceId, member.workspace.id),
      });
      expect(before).toHaveLength(3);

      // Delete the workspace-level label via the API
      mockAuthenticatedSession(member.user);
      const { app } = createApp();

      const response = await app.request(`/api/label/${workspaceLabel.id}`, {
        method: "DELETE",
      });

      expect(response.status).toBe(200);

      // Verify the workspace label and task-level copies are all gone
      const remaining = await db.query.labelTable.findMany({
        where: eq(schema.labelTable.workspaceId, member.workspace.id),
      });
      expect(remaining).toHaveLength(0);
    });

    it("does not affect unrelated labels when deleting a workspace label", async () => {
      const member = await createWorkspaceMember();
      const { project, columns } = await createProjectFixture({
        workspaceId: member.workspace.id,
      });

      const [task] = await db
        .insert(schema.taskTable)
        .values({
          projectId: project.id,
          userId: member.user.id,
          title: "Task",
          status: "to-do",
          columnId: columns.todo.id,
          priority: "medium",
          number: 1,
          position: 1,
        })
        .returning();

      // Create two different workspace labels
      const [labelBug] = await db
        .insert(schema.labelTable)
        .values({
          name: "Bug",
          color: "#ef4444",
          workspaceId: member.workspace.id,
          taskId: null,
        })
        .returning();

      const [labelFeature] = await db
        .insert(schema.labelTable)
        .values({
          name: "Feature",
          color: "#3b82f6",
          workspaceId: member.workspace.id,
          taskId: null,
        })
        .returning();

      // Create task-level copies for both
      await db.insert(schema.labelTable).values({
        name: "Bug",
        color: "#ef4444",
        workspaceId: member.workspace.id,
        taskId: task.id,
      });

      const [featureCopy] = await db
        .insert(schema.labelTable)
        .values({
          name: "Feature",
          color: "#3b82f6",
          workspaceId: member.workspace.id,
          taskId: task.id,
        })
        .returning();

      mockAuthenticatedSession(member.user);
      const { app } = createApp();

      // Delete only the "Bug" workspace label
      const response = await app.request(`/api/label/${labelBug.id}`, {
        method: "DELETE",
      });
      expect(response.status).toBe(200);

      // "Feature" workspace label and its task-level copy should still exist
      const featureWorkspace = await db.query.labelTable.findFirst({
        where: eq(schema.labelTable.id, labelFeature.id),
      });
      expect(featureWorkspace).toBeDefined();

      const featureTaskCopy = await db.query.labelTable.findFirst({
        where: eq(schema.labelTable.id, featureCopy.id),
      });
      expect(featureTaskCopy).toBeDefined();
    });
  });
});
