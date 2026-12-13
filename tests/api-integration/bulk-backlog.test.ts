import { drainEventWork } from "../../apps/api/src/events/pending";
import { eq } from "drizzle-orm";
import { beforeEach, expect, it, vi } from "vite-plus/test";
import db, {
  getDatabase,
  getDatabasePool,
  schema,
} from "../../apps/api/src/database";
import reorderColumns from "../../apps/api/src/column/controllers/reorder-columns";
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
  const expectedColumn = {
    projectId: project.id,
    workspaceId: workspace.id,
    columnId: columns.todo.id,
    name: columns.todo.name,
    slug: columns.todo.slug,
  };
  const submit = (changes: Record<string, unknown> = {}) =>
    app.request("/api/task/bulk", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        operation: "updateStatus",
        value: columns.todo.slug,
        taskIds: tasks.map(({ id }) => id),
        expectedColumn,
        ...changes,
      }),
    });
  const archive = (columnId: string, taskIds = tasks.map(({ id }) => id)) =>
    submit({
      value: "archived",
      taskIds,
      expectedColumn: {
        ...expectedColumn,
        columnId,
        name: columns.done.name,
        slug: columns.done.slug,
      },
    });
  const read = (index: number) =>
    db.query.taskTable.findFirst({
      where: eq(schema.taskTable.id, tasks[index].id),
    });
  return {
    app,
    expectedColumn,
    submit,
    archive,
    read,
    tasks,
    user,
    workspace,
    project,
    columns,
  };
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
  { a: -2, z: -1, first: "a" },
  { a: -1, z: -1, first: "a" },
  { a: -1, z: -2, first: "z" },
])(
  "confirms by position and ID after a concurrent reorder to a=$a and z=$z",
  async ({ a, z, first }) => {
    const { project, columns, expectedColumn, read, submit } = await fixture();
    await db
      .update(schema.columnTable)
      .set({ id: "z", position: -2 })
      .where(eq(schema.columnTable.id, columns.todo.id));
    await db
      .update(schema.columnTable)
      .set({ id: "a", position: -1 })
      .where(eq(schema.columnTable.id, columns.inProgress.id));
    expectedColumn.columnId = "z";

    const gate = await getDatabasePool().connect();
    const waiting = (count: number) =>
      vi.waitFor(
        async () => {
          await gate.query("SELECT pg_stat_clear_snapshot()");
          const result = await gate.query(
            `SELECT pid FROM pg_stat_activity WHERE datname = current_database()
             AND wait_event_type = 'Lock' AND query LIKE '%"column"%'`,
          );
          expect(result.rowCount).toBe(count);
        },
        { timeout: 5000 },
      );
    let reordering: ReturnType<typeof reorderColumns> | undefined;
    let confirmation: Promise<Response> | undefined;
    try {
      // Queue the reorder first on "a". A display-order reader would take
      // "z" before waiting on "a", deadlocking as soon as the gate opens.
      await gate.query("BEGIN");
      await gate.query('SELECT id FROM "column" WHERE id = $1 FOR UPDATE', [
        "a",
      ]);
      reordering = reorderColumns(project.id, [
        { id: "z", position: z },
        { id: "a", position: a },
      ]);
      await waiting(1);
      confirmation = Promise.resolve(submit());
      await waiting(2);
    } finally {
      await gate.query("ROLLBACK");
      gate.release();
      await Promise.allSettled([reordering, confirmation]);
    }
    const [order, response] = await Promise.all([reordering, confirmation]);
    expect(order[0].id).toBe(first);
    expect(response.status).toBe(first === "z" ? 200 : 409);
    expect(await read(0)).toMatchObject(
      first === "z"
        ? { status: columns.todo.slug, columnId: "z" }
        : { status: "planned", columnId: null },
    );
  },
);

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
    Array.from({ length: 65_536 }, (_, index) => String(index)),
  ]) {
    expect((await submit({ taskIds })).status).toBe(409);
  }
  expect((await read(0))?.status).toBe("planned");
});

it("rejects malformed or inapplicable guards before any task mutation", async () => {
  const { submit, read, project } = await fixture();
  for (const expectedColumn of [
    null,
    [],
    false,
    { projectId: project.id, columnId: 1 },
  ]) {
    expect((await submit({ expectedColumn })).status).toBe(400);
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
        expectedColumn: {
          projectId: other.project.id,
          workspaceId: workspace.id,
          name: other.columns.todo.name,
          slug: other.columns.todo.slug,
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

it("accepts the real private board column, whose public id is the slug", async () => {
  const { app, project, columns, workspace, submit, read } = await fixture();
  const response = await app.request("/api/task/tasks/" + project.id);
  expect(response.status).toBe(200);
  const { data } = await response.json();
  const column = data.columns[0];
  expect(column).toMatchObject({
    id: columns.todo.slug,
    columnId: columns.todo.id,
  });
  expect(
    (
      await submit({
        expectedColumn: {
          workspaceId: workspace.id,
          projectId: data.id,
          columnId: column.columnId,
          name: column.name,
          slug: column.slug,
        },
      })
    ).status,
  ).toBe(200);
  expect((await read(0))?.columnId).toBe(columns.todo.id);
});

it.each(["renamed", "reordered", "workspace"])(
  "refuses an outdated %s confirmation",
  async (reason) => {
    const { submit, read, columns, expectedColumn } = await fixture();
    if (reason === "renamed")
      await db
        .update(schema.columnTable)
        .set({ name: "New name" })
        .where(eq(schema.columnTable.id, columns.todo.id));
    if (reason === "reordered")
      await db
        .update(schema.columnTable)
        .set({ position: -1 })
        .where(eq(schema.columnTable.id, columns.inProgress.id));
    if (reason === "workspace")
      expectedColumn.workspaceId = "previous-workspace";
    expect((await submit()).status).toBe(409);
    expect((await read(0))?.status).toBe("planned");
  },
);

it("counts repeated task IDs once in a confirmed move", async () => {
  const { submit, tasks } = await fixture();
  const response = await submit({
    taskIds: [tasks[0].id, tasks[0].id, tasks[1].id],
  });
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({
    success: true,
    updatedCount: 2,
  });
});

it("preserves instance admin access without workspace membership", async () => {
  const { user, submit } = await fixture();
  await db
    .update(schema.userTable)
    .set({ role: "admin" })
    .where(eq(schema.userTable.id, user.id));
  await db
    .delete(schema.workspaceUserTable)
    .where(eq(schema.workspaceUserTable.userId, user.id));
  mockAuthenticatedSession({ ...user, role: "admin" });
  expect((await submit()).status).toBe(200);
});

it.each(["unchanged", "moved", "reopened", "not final"])(
  "checks a confirmed archive under lock when tasks are %s",
  async (change) => {
    const { archive, read, columns, workspace, tasks } = await fixture();
    const done = columns.done;
    await db
      .update(schema.taskTable)
      .set({ status: done.slug, columnId: done.id });
    if (change === "moved") {
      const other = await createProjectFixture({ workspaceId: workspace.id });
      await db
        .update(schema.taskTable)
        .set({ projectId: other.project.id, columnId: other.columns.done.id })
        .where(eq(schema.taskTable.id, tasks[1].id));
    }
    if (change === "reopened")
      await db
        .update(schema.taskTable)
        .set({ status: columns.todo.slug, columnId: columns.todo.id })
        .where(eq(schema.taskTable.id, tasks[1].id));
    if (change === "not final")
      await db
        .update(schema.columnTable)
        .set({ isFinal: false })
        .where(eq(schema.columnTable.id, done.id));
    const response = await archive(done.id);
    expect(response.status).toBe(change === "unchanged" ? 200 : 409);
    expect((await read(0))?.status).toBe(
      change === "unchanged" ? "archived" : done.slug,
    );
  },
);

it.each([true, false])(
  "archives only the confirmed physical column when its duplicate is final=%s",
  async (isFinal) => {
    const { archive, read, columns, tasks, project } = await fixture();
    const done = columns.done;
    const [sibling] = await db
      .insert(schema.columnTable)
      .values({
        projectId: project.id,
        name: done.name,
        slug: done.slug,
        position: done.position - 1,
        isFinal,
      })
      .returning();
    await db
      .update(schema.taskTable)
      .set({ status: done.slug, columnId: done.id });
    await db
      .update(schema.taskTable)
      .set({ columnId: sibling.id })
      .where(eq(schema.taskTable.id, tasks[1].id));

    expect((await archive(sibling.id, [tasks[0].id])).status).toBe(409);
    expect((await archive(done.id)).status).toBe(409);
    expect(await read(0)).toMatchObject({
      status: done.slug,
      columnId: done.id,
    });

    const response = await archive(done.id, [tasks[0].id]);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ updatedCount: 1 });
    expect(await read(0)).toMatchObject({ status: "archived", columnId: null });
    expect(await read(1)).toMatchObject({
      status: done.slug,
      columnId: sibling.id,
    });
  },
);

it.each([
  { position: 1, isFinal: true, fallback: "a" },
  { position: 2, isFinal: true, fallback: "z" },
  { position: 2, isFinal: false, fallback: "a" },
])(
  "uses board fallback for null and stale links with duplicate position=$position final=$isFinal",
  async ({ position, isFinal, fallback }) => {
    const { archive, read, columns, tasks, project } = await fixture();
    const done = columns.done;
    await db
      .update(schema.columnTable)
      .set({ id: "z", position: 1 })
      .where(eq(schema.columnTable.id, done.id));
    await db.insert(schema.columnTable).values({
      id: "a",
      projectId: project.id,
      name: done.name,
      slug: done.slug,
      position,
      isFinal,
    });
    await db.update(schema.taskTable).set({ status: done.slug });
    await db
      .update(schema.taskTable)
      .set({ columnId: columns.todo.id })
      .where(eq(schema.taskTable.id, tasks[1].id));

    expect((await archive(fallback === "a" ? "z" : "a")).status).toBe(409);
    expect(await read(0)).toMatchObject({ status: done.slug, columnId: null });
    expect(await read(1)).toMatchObject({
      status: done.slug,
      columnId: columns.todo.id,
    });
    expect((await archive(fallback)).status).toBe(isFinal ? 200 : 409);
    for (const index of [0, 1])
      expect((await read(index))?.status).toBe(
        isFinal ? "archived" : done.slug,
      );
  },
);

it("commits an archive with its history before returning and records it only once", async () => {
  const { archive, read, columns, tasks, user } = await fixture();
  const taskId = tasks[0].id;
  await db
    .update(schema.taskTable)
    .set({ status: columns.done.slug, columnId: columns.done.id })
    .where(eq(schema.taskTable.id, taskId));

  const gate = await getDatabasePool().connect();
  let response: Promise<Response> | undefined;
  try {
    await gate.query("BEGIN");
    await gate.query('LOCK TABLE "activity" IN SHARE MODE');
    response = Promise.resolve(archive(columns.done.id, [taskId]));
    await vi.waitFor(
      async () => {
        await gate.query("SELECT pg_stat_clear_snapshot()");
        const waiting = await gate.query(
          `SELECT 1 FROM pg_stat_activity WHERE datname = current_database()
          AND wait_event_type = 'Lock' AND query ILIKE '%insert into "activity"%'`,
        );
        expect(waiting.rowCount).toBeGreaterThan(0);
      },
      { timeout: 5000 },
    );
    // Another session cannot see an archived task without its history row.
    expect((await read(0))?.status).toBe(columns.done.slug);
  } finally {
    await gate.query("ROLLBACK");
    gate.release();
    await Promise.allSettled([response]);
  }
  expect((await response).status).toBe(200);
  const history = () =>
    db.query.activityTable.findMany({
      where: eq(schema.activityTable.taskId, taskId),
    });
  const entries = await history();
  expect(entries).toMatchObject([
    {
      taskId,
      userId: user.id,
      type: "status_changed",
      eventData: { oldStatus: columns.done.slug, newStatus: "archived" },
    },
  ]);
  await drainEventWork();
  expect(await history()).toEqual(entries);
});
