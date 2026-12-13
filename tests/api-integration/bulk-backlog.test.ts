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

async function fixture() {
  const { user, workspace } = await createWorkspaceMember();
  const { project, columns } = await createProjectFixture({
    workspaceId: workspace.id,
  });
  const tasks = await db
    .insert(schema.taskTable)
    .values(
      ["First", "Second"].map((title, index) => ({
        projectId: project.id,
        title,
        number: index + 1,
        status: "planned",
      })),
    )
    .returning();
  mockAuthenticatedSession(user);
  const { app } = createApp();
  const expectedBacklog = { projectId: project.id, columnId: columns.todo.id };
  const submit = (changes: Record<string, unknown> = {}) =>
    app.request("/api/task/bulk", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        operation: "updateStatus",
        value: columns.todo.slug,
        taskIds: tasks.map(({ id }) => id),
        expectedBacklog,
        ...changes,
      }),
    });
  const read = (index: number) =>
    db.query.taskTable.findFirst({
      where: eq(schema.taskTable.id, tasks[index].id),
    });
  return { submit, read, tasks, user, workspace, project, columns };
}

it("commits just one of two simultaneous confirmations", async () => {
  const { submit, read, columns } = await fixture();
  const responses = await Promise.all([submit(), submit()]);
  expect(responses.map(({ status }) => status).sort()).toEqual([200, 409]);
  const response = responses.find(({ ok }) => ok)!;
  expect(await response.json()).toEqual({ success: true, updatedCount: 2 });
  for (const index of [0, 1]) {
    expect(await read(index)).toMatchObject({
      status: columns.todo.slug,
      columnId: columns.todo.id,
    });
  }
});

it.each([
  "changed status",
  "changed project",
  "changed workspace",
  "removed",
  "final",
  "ambiguous",
  "replaced",
  "deleted",
])(
  "rejects a stale Move All after a task or column was %s, leaving the other task untouched",
  async (change) => {
    const { submit, read, tasks, columns, project, workspace } =
      await fixture();
    const transaction = db.transaction.bind(db);
    vi.spyOn(getDatabase(), "transaction").mockImplementationOnce(
      async (apply, config) => {
        // The write races the last read before the transaction takes its locks.
        const task = eq(schema.taskTable.id, tasks[1].id);
        const column = eq(schema.columnTable.id, columns.todo.id);
        if (change === "changed status") {
          await db
            .update(schema.taskTable)
            .set({ status: "archived" })
            .where(task);
        } else if (change === "changed project") {
          const other = await createProjectFixture({
            workspaceId: workspace.id,
          });
          await db
            .update(schema.taskTable)
            .set({ projectId: other.project.id })
            .where(task);
        } else if (change === "changed workspace") {
          const other = await createWorkspaceMember();
          await db
            .update(schema.projectTable)
            .set({ workspaceId: other.workspace.id })
            .where(eq(schema.projectTable.id, project.id));
        } else if (change === "removed") {
          await db.delete(schema.taskTable).where(task);
        } else if (change === "final") {
          await db
            .update(schema.columnTable)
            .set({ isFinal: true })
            .where(column);
        } else if (change === "deleted") {
          await db.delete(schema.columnTable).where(column);
        } else {
          if (change === "replaced")
            await db.delete(schema.columnTable).where(column);
          await db.insert(schema.columnTable).values({
            projectId: project.id,
            name: "To do",
            slug: columns.todo.slug,
            isFinal: change === "ambiguous",
          });
        }
        return transaction(apply, config);
      },
    );

    expect((await submit()).status).toBe(409);
    expect(await read(0)).toMatchObject({ status: "planned", columnId: null });
    expect((await read(1))?.status).toBe(
      change === "removed"
        ? undefined
        : change === "changed status"
          ? "archived"
          : "planned",
    );
  },
);

it("rejects a short or missing selection, including more than 65,535 task IDs", async () => {
  const { submit, read, tasks } = await fixture();
  for (const taskIds of [
    [tasks[0].id, "missing"],
    ["missing"],
    [tasks[0].id, tasks[0].id],
    Array.from({ length: 65_536 }, (_, index) => String(index)),
  ]) {
    expect((await submit({ taskIds })).status).toBe(409);
  }
  expect((await read(0))?.status).toBe("planned");
});

it("rejects malformed or inapplicable guards before any task mutation", async () => {
  const { submit, read, project } = await fixture();
  for (const expectedBacklog of [
    null,
    [],
    false,
    { projectId: project.id, columnId: 1 },
  ]) {
    expect((await submit({ expectedBacklog })).status).toBe(400);
  }
  expect((await submit({ operation: "delete" })).status).toBe(400);
  expect((await submit({ value: "archived" })).status).toBe(409);
  expect((await read(0))?.status).toBe("planned");
});

it("cannot use an accessible project's guard to modify tasks from another project", async () => {
  const { submit, read, workspace, user } = await fixture();
  const other = await createProjectFixture({ workspaceId: workspace.id });
  await db.insert(schema.workspaceMemberAccessTable).values({
    workspaceId: workspace.id,
    userId: user.id,
    projectAccess: "selected",
  });
  await db.insert(schema.workspaceMemberProjectTable).values({
    workspaceId: workspace.id,
    userId: user.id,
    projectId: other.project.id,
  });
  expect((await submit()).status).toBe(403);
  expect(
    (
      await submit({
        expectedBacklog: {
          projectId: other.project.id,
          columnId: other.columns.todo.id,
        },
      })
    ).status,
  ).toBe(409);
  expect((await read(0))?.status).toBe("planned");
});

it.each(["membership", "project"])(
  "rechecks %s access under lock when confirming a move",
  async (permission) => {
    const { submit, read, workspace, user } = await fixture();
    const transaction = db.transaction.bind(db);
    const revoke = vi
      .spyOn(getDatabase(), "transaction")
      .mockImplementationOnce(async (apply, config) => {
        if (permission === "membership") {
          await db
            .delete(schema.workspaceUserTable)
            .where(eq(schema.workspaceUserTable.userId, user.id));
        } else {
          await db.insert(schema.workspaceMemberAccessTable).values({
            workspaceId: workspace.id,
            userId: user.id,
            projectAccess: "selected",
          });
        }
        return transaction(apply, config);
      });
    try {
      expect((await submit()).status).toBe(403);
      expect(await read(0)).toMatchObject({
        status: "planned",
        columnId: null,
      });
      expect(await read(1)).toMatchObject({
        status: "planned",
        columnId: null,
      });
    } finally {
      revoke.mockRestore();
    }
  },
);
