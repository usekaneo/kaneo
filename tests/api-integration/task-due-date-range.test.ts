import { eq } from "drizzle-orm";
import { beforeEach, expect, it, vi } from "vite-plus/test";
import db, { getDatabase, schema } from "../../apps/api/src/database";
import { createApp } from "../../apps/api/src/index";
import { mockAuthenticatedSession } from "./helpers/auth";
import { resetTestDatabase } from "./helpers/database";
import {
  createProjectFixture,
  createWorkspaceMember,
} from "./helpers/fixtures";

beforeEach(resetTestDatabase);

it.each(["single", "bulk"])(
  "checks the locked start date before a %s due-date update",
  async (mode) => {
    const { user, workspace } = await createWorkspaceMember();
    const { project } = await createProjectFixture({
      workspaceId: workspace.id,
    });
    const dueDate = new Date("2030-01-19");
    const [first, second] = await db
      .insert(schema.taskTable)
      .values([
        { projectId: project.id, title: "First", number: 1, dueDate },
        { projectId: project.id, title: "Second", number: 2, dueDate },
      ])
      .returning();
    await db
      .insert(schema.taskReminderSentTable)
      .values({ taskId: second.id, reminderType: "due_today" });
    mockAuthenticatedSession(user);
    const { app } = createApp();

    // Another edit commits after the initial read, before the write takes its lock.
    const transaction = db.transaction.bind(db);
    vi.spyOn(getDatabase(), "transaction").mockImplementationOnce(
      async (apply, config) => {
        await db
          .update(schema.taskTable)
          .set({ startDate: new Date("2030-01-15") })
          .where(eq(schema.taskTable.id, second.id));
        return transaction(apply, config);
      },
    );

    const headers = { "content-type": "application/json" };
    const update = (value: string | null) =>
      mode === "single"
        ? app.request(`/api/task/due-date/${second.id}`, {
            method: "PUT",
            headers,
            body: JSON.stringify({ dueDate: value ?? undefined }),
          })
        : app.request("/api/task/bulk", {
            method: "PATCH",
            headers,
            body: JSON.stringify({
              taskIds: [first.id, second.id],
              operation: "updateDueDate",
              value,
            }),
          });

    expect((await update("2030-01-10")).status).toBe(400);
    const tasks = await db.query.taskTable.findMany({
      where: eq(schema.taskTable.projectId, project.id),
    });
    expect(tasks.map((task) => task.dueDate)).toEqual([dueDate, dueDate]);
    expect(await db.query.taskReminderSentTable.findMany()).toHaveLength(1);

    expect((await update("2030-01-15")).status).toBe(200);
    expect((await update(null)).status).toBe(200);
    const cleared = await db.query.taskTable.findFirst({
      where: eq(schema.taskTable.id, second.id),
    });
    expect(cleared?.dueDate).toBeNull();
  },
);
