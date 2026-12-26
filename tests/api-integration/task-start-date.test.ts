import { eq } from "drizzle-orm";
import { assert, beforeEach, expect, it, vi } from "vite-plus/test";
import db, { getDatabase, schema } from "../../apps/api/src/database";
import { drainEventWork } from "../../apps/api/src/events/pending";
import { createApp } from "../../apps/api/src/index";
import {
  addConnection,
  initializeWebSocketAdapter,
  removeConnection,
  shutdownWebSocketAdapter,
} from "../../apps/api/src/ws";
import { mockAuthenticatedSession } from "./helpers/auth";
import { resetTestDatabase } from "./helpers/database";
import { insertFixture, createProjectFixture } from "./helpers/fixtures";
import { addWorkspaceMember } from "./helpers/project-access/add-workspace-member";
import { createRestrictedWorkspace } from "./helpers/project-access/create-restricted-workspace";
import { createReadSurfaceReader } from "./helpers/read-surface-reader";

beforeEach(resetTestDatabase);

function patchTask(id: string, body: unknown) {
  return createApp().app.request(`/api/task/${id}`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function fixture(canUpdate = true) {
  const { user, workspace } = await createReadSurfaceReader("custom-role", {
    project: ["read"],
    task: canUpdate ? ["read", "update"] : ["read"],
  });
  const { project, columns } = await createProjectFixture({
    workspaceId: workspace.id,
  });
  const assignee = await addWorkspaceMember(workspace.id);
  const task = await insertFixture(schema.taskTable, {
    projectId: project.id,
    title: "New title from another client",
    description: "x".repeat(70_000),
    position: 99,
    priority: "urgent",
    status: columns.todo.slug,
    columnId: columns.todo.id,
    userId: assignee.id,
    dueDate: new Date("2030-01-20"),
  });
  return { user, workspace, task, columns };
}

it("sets and clears only the start date without assignment permission and refreshes other boards", async () => {
  const { user, workspace, task } = await fixture();
  await db.insert(schema.taskReminderSentTable).values({
    taskId: task.id,
    reminderType: "configured_before",
  });
  assert(task.dueDate);
  await initializeWebSocketAdapter();
  const messages: unknown[] = [];
  const connection = addConnection(
    task.projectId,
    {
      readyState: 1,
      url: null,
      protocol: null,
      binaryType: "arraybuffer",
      close: vi.fn(),
      send(data) {
        messages.push(typeof data === "string" ? JSON.parse(data) : data);
      },
    },
    user.id,
    "other-client",
    workspace.id,
  );
  try {
    for (const startDate of [task.dueDate.toISOString(), null]) {
      messages.length = 0;
      const response = await patchTask(task.id, { startDate });
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({
        startDate,
        description: null,
        descriptionDeferred: true,
      });
      expect(await db.query.taskTable.findFirst()).toEqual({
        ...task,
        startDate: startDate && new Date(startDate),
        updatedAt: expect.any(Date),
      });
      expect(await db.query.taskReminderSentTable.findMany()).toHaveLength(1);
      await vi.waitFor(() =>
        expect(messages).toEqual([
          { type: "TASK_UPDATED", projectId: task.projectId, taskId: task.id },
        ]),
      );
    }
  } finally {
    removeConnection(task.projectId, connection);
    await shutdownWebSocketAdapter();
  }
});

it("keeps boundary-sized text in a date response and full text in a content edit", async () => {
  const { task } = await fixture();
  const boundary = "ä".repeat(32 * 1024);
  await db
    .update(schema.taskTable)
    .set({ description: boundary })
    .where(eq(schema.taskTable.id, task.id));
  const edit = await patchTask(task.id, { startDate: "2030-01-19" });
  expect(edit.status).toBe(200);
  expect(await edit.json()).toMatchObject({
    description: boundary,
    descriptionDeferred: false,
  });
  const description = boundary + "ä";
  const updated = await patchTask(task.id, { description, startDate: null });
  expect(updated.status).toBe(200);
  expect(await updated.json()).toMatchObject({ description, startDate: null });
  expect((await db.query.taskTable.findFirst())?.description).toBe(description);
});

it("rejects missing and invalid date changes", async () => {
  const { task } = await fixture();
  for (const body of [
    {},
    { startDate: 0 },
    { startDate: "" },
    { startDate: "invalid" },
    { startDate: "2030-01-21" },
  ]) {
    expect((await patchTask(task.id, body)).status).toBe(400);
  }
  expect(await db.query.taskTable.findFirst()).toEqual(task);
});

it("checks the latest due date after acquiring the task lock", async () => {
  const { task } = await fixture();
  const transaction = db.transaction.bind(db);
  vi.spyOn(getDatabase(), "transaction").mockImplementationOnce(
    async (apply, config) => {
      await db
        .update(schema.taskTable)
        .set({ dueDate: new Date("2030-01-10") })
        .where(eq(schema.taskTable.id, task.id));
      return transaction(apply, config);
    },
  );
  expect((await patchTask(task.id, { startDate: "2030-01-11" })).status).toBe(
    400,
  );
  expect((await db.query.taskTable.findFirst())?.startDate).toBeNull();
});

it("requires task:update", async () => {
  const { task } = await fixture(false);
  expect((await patchTask(task.id, { startDate: "2030-01-01" })).status).toBe(
    403,
  );
  expect(await db.query.taskTable.findFirst()).toEqual(task);
});

it("rechecks access when the task was moved to a restricted project after authorization", async () => {
  const { restricted, alphaTask, beta, betaTask } =
    await createRestrictedWorkspace();
  mockAuthenticatedSession(restricted);
  const body = { startDate: "2030-01-01" };
  expect((await patchTask(betaTask.id, body)).status).toBe(403);
  const transaction = db.transaction.bind(db);
  vi.spyOn(getDatabase(), "transaction").mockImplementationOnce(
    async (apply, config) => {
      await db
        .update(schema.taskTable)
        .set({ projectId: beta.id, columnId: null, number: 2 })
        .where(eq(schema.taskTable.id, alphaTask.id));
      return transaction(apply, config);
    },
  );
  expect((await patchTask(alphaTask.id, body)).status).toBe(403);
  expect(
    (await db.query.taskTable.findMany()).every(
      (task) => task.startDate === null,
    ),
  ).toBe(true);
});

async function recurringTask(state: "todo" | "done") {
  const { task, columns } = await fixture();
  const recurrence = {
    frequency: "weekly",
    interval: 1,
    timeZone: "UTC",
  } as const;
  await db
    .update(schema.projectTable)
    .set({ lastTaskNumber: 1 })
    .where(eq(schema.projectTable.id, task.projectId));
  await db
    .update(schema.taskTable)
    .set({
      recurrence,
      number: 1,
      description: "Recurring",
      userId: null,
      status: columns[state].slug,
      columnId: columns[state].id,
    })
    .where(eq(schema.taskTable.id, task.id));
  return { task, columns, recurrence };
}

it("leaves a completed task's pending recurrence untouched on a date-only edit", async () => {
  const { task, recurrence } = await recurringTask("done");
  const response = await patchTask(task.id, {
    startDate: "2030-02-01",
    dueDate: "2030-02-02",
    dueDateTimeZone: "UTC",
  });
  expect(response.status).toBe(200);
  await drainEventWork();
  expect(await db.query.taskTable.findMany()).toMatchObject([
    { id: task.id, recurrence, dueDateTimeZone: "UTC" },
  ]);
});

it("continues the series once when the same PATCH changes dates and completes the task", async () => {
  const { task, columns, recurrence } = await recurringTask("todo");
  const response = await patchTask(task.id, {
    startDate: "2030-02-01",
    dueDate: "2030-02-02",
    status: columns.done.slug,
  });
  expect(response.status).toBe(200);
  await drainEventWork();

  const tasks = await db.query.taskTable.findMany({
    orderBy: schema.taskTable.number,
  });
  expect(tasks).toHaveLength(2);
  expect(tasks[0]).toMatchObject({ id: task.id, recurrence: null });
  expect(tasks[1]).toMatchObject({
    recurrence,
    startDate: new Date("2030-02-08"),
    dueDate: new Date("2030-02-09"),
    dueDateTimeZone: recurrence.timeZone,
  });
});

it.each(["member", "role"])(
  "rechecks the %s after middleware authorization",
  async (change) => {
    const { task, user, workspace } = await fixture();
    const transaction = db.transaction.bind(db);
    vi.spyOn(getDatabase(), "transaction").mockImplementationOnce(
      async (apply, config) => {
        if (change === "member") {
          await db
            .delete(schema.workspaceUserTable)
            .where(eq(schema.workspaceUserTable.userId, user.id));
        } else {
          await db
            .update(schema.workspaceRoleTable)
            .set({
              permission: JSON.stringify({ task: ["read"], project: ["read"] }),
            })
            .where(eq(schema.workspaceRoleTable.workspaceId, workspace.id));
        }
        return transaction(apply, config);
      },
    );
    expect((await patchTask(task.id, { startDate: "2030-01-12" })).status).toBe(
      403,
    );
    expect(await db.query.taskTable.findFirst()).toEqual(task);
  },
);
