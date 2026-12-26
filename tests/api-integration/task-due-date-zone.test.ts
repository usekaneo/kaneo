import { beforeEach, expect, it } from "vite-plus/test";
import db, { schema } from "../../apps/api/src/database";
import { createApp } from "../../apps/api/src/index";
import { mockAuthenticatedSession } from "./helpers/auth";
import { resetTestDatabase } from "./helpers/database";
import {
  createProjectFixture,
  createWorkspaceMember,
} from "./helpers/fixtures";

beforeEach(resetTestDatabase);

const zone = "America/New_York";
const fields = {
  title: "Due in New York",
  status: "to-do",
  priority: "low",
  description: "",
};

async function fixture() {
  const { user, workspace } = await createWorkspaceMember({ role: "owner" });
  const { project } = await createProjectFixture({ workspaceId: workspace.id });
  mockAuthenticatedSession(user);
  const { app } = createApp();
  const request = (method: string, path: string, body?: object) =>
    app.request(`/api/task/${path}`, {
      method,
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  return { request, projectId: project.id };
}

it("keeps the picker day across creation, a full edit from an older client and partial edits", async () => {
  const { request, projectId } = await fixture();
  const created = await request("POST", projectId, {
    ...fields,
    dueDate: "2026-03-08",
    dueDateTimeZone: zone,
  });
  expect(created.status).toBe(200);
  const task = await created.json();
  expect(task).toMatchObject({
    dueDate: "2026-03-08T05:00:00.000Z",
    dueDateTimeZone: zone,
  });
  await db.insert(schema.taskReminderSentTable).values({
    taskId: task.id,
    reminderType: "configured_before",
  });

  const edited = await request("PUT", task.id, {
    ...fields,
    title: "New title",
    projectId,
    position: task.position,
    dueDate: task.dueDate,
  });
  expect(await edited.json()).toMatchObject({ dueDateTimeZone: zone });
  const patch = (body: object) => request("PATCH", task.id, body);
  const priority = await patch({ priority: "high" });
  expect(await priority.json()).toMatchObject({
    dueDateTimeZone: zone,
  });
  expect(await db.query.taskReminderSentTable.findMany()).toHaveLength(1);

  const sameDay = await patch({
    dueDate: "2026-03-09T03:30:00Z",
    dueDateTimeZone: zone,
  });
  expect(sameDay.status).toBe(200);
  expect(await db.query.taskReminderSentTable.findMany()).toHaveLength(1);

  const changed = await patch({ dueDate: "2026-04-05T17:00:00Z" });
  expect(await changed.json()).toMatchObject({
    dueDate: "2026-04-05T17:00:00.000Z",
    dueDateTimeZone: null,
  });
  expect(await db.query.taskReminderSentTable.findMany()).toHaveLength(0);
  const full = await request("PUT", task.id, {
    ...fields,
    projectId,
    position: task.position,
    dueDate: "2026-04-07T15:00:00.000Z",
    dueDateTimeZone: null,
  });
  expect(await full.json()).toMatchObject({
    dueDate: "2026-04-07T15:00:00.000Z",
    dueDateTimeZone: null,
  });
  const picked = await patch({ dueDate: " 2026-04-07 " });
  expect(await picked.json()).toMatchObject({
    dueDate: "2026-04-07T00:00:00.000Z",
    dueDateTimeZone: "UTC",
  });
  const cleared = await patch({ dueDate: null });
  expect(await cleared.json()).toMatchObject({
    dueDate: null,
    dueDateTimeZone: null,
  });
});

it("clamps start-only edits within a selected due day without resetting reminders", async () => {
  const { request, projectId } = await fixture();
  const dueDateTimeZone = "Asia/Bangkok";
  const created = await request("POST", projectId, {
    ...fields,
    dueDate: "2026-04-06",
    dueDateTimeZone,
  });
  const { id } = await created.json();
  await db
    .insert(schema.taskReminderSentTable)
    .values({ taskId: id, reminderType: "configured_before" });
  const startDate = "2026-04-06T07:00:00.000Z";
  const edit = await request("PATCH", id, { startDate });
  expect(edit.status).toBe(200);
  expect(await edit.json()).toMatchObject({
    startDate,
    dueDate: startDate,
    dueDateTimeZone,
  });
  expect(await db.query.taskReminderSentTable.findMany()).toHaveLength(1);
  expect(
    (await request("PATCH", id, { startDate: "2026-04-06T17:00:00Z" })).status,
  ).toBe(400);
});

it("distinguishes an omitted zone from an explicit null on a full edit", async () => {
  const { request, projectId } = await fixture();
  const created = await request("POST", projectId, {
    ...fields,
    dueDate: "2026-03-08",
    dueDateTimeZone: zone,
  });
  const { id, dueDate, position } = await created.json();
  const full = { ...fields, projectId, dueDate, position };
  await db
    .insert(schema.taskReminderSentTable)
    .values({ taskId: id, reminderType: "configured_before" });
  expect(await (await request("PUT", id, full)).json()).toMatchObject({
    dueDateTimeZone: zone,
  });
  expect(
    await (await request("PUT", id, { ...full, dueDateTimeZone: null })).json(),
  ).toMatchObject({ dueDate, dueDateTimeZone: null });
  expect(await db.query.taskReminderSentTable.findMany()).toHaveLength(0);
});

it("normalizes aliases before filtering due dates in PostgreSQL", async () => {
  const { request, projectId } = await fixture();
  const created = await request("POST", projectId, {
    ...fields,
    dueDate: "2026-04-06",
    dueDateTimeZone: "US/Pacific-New",
  });
  expect(created.status).toBe(200);
  const page = await request(
    "GET",
    `tasks/${projectId}?sortBy=dueDate&dueDateFilterTimeZone=US%2FPacific-New&dueAfter=2026-04-06T07:00:00Z`,
  );
  expect(page.status).toBe(200);
  expect((await page.json()).pagination.total).toBe(1);
  expect(await created.json()).toMatchObject({
    dueDateTimeZone: "America/Los_Angeles",
  });
});

it.each(["single", "bulk"])(
  "keeps %s reminder claims for the same day and resets them when just the zone changes the deadline",
  async (mode) => {
    const { request, projectId } = await fixture();
    const dueDate = "2026-03-08T05:00:00.000Z";
    const created = await request("POST", projectId, {
      ...fields,
      dueDate,
      dueDateTimeZone: zone,
    });
    const { id } = await created.json();
    await db.insert(schema.taskReminderSentTable).values({
      taskId: id,
      reminderType: "configured_before",
    });
    const update = (value?: string, dueDateTimeZone?: string) =>
      mode === "single"
        ? request("PUT", `due-date/${id}`, { dueDate: value, dueDateTimeZone })
        : request("PATCH", "bulk", {
            taskIds: [id],
            operation: "updateDueDate",
            value: value ?? null,
            dueDateTimeZone,
          });
    const activity = () =>
      db.query.activityTable.findMany({
        where: (table, { eq }) => eq(table.type, "due_date_changed"),
      });

    expect((await update(dueDate, zone)).status).toBe(200);
    expect(await activity()).toHaveLength(0);
    expect(await db.query.taskReminderSentTable.findMany()).toHaveLength(1);

    // The same instant is March 7 in California and March 8 in New York.
    const nextZone = "America/Los_Angeles";
    expect((await update(dueDate, nextZone)).status).toBe(200);
    expect(await activity()).toMatchObject([
      {
        eventData: {
          oldDueDate: dueDate,
          newDueDate: dueDate,
          oldDueDateTimeZone: zone,
          newDueDateTimeZone: nextZone,
        },
      },
    ]);
    expect(await db.query.taskReminderSentTable.findMany()).toHaveLength(0);
    expect((await update()).status).toBe(200);
    expect(await db.query.taskTable.findFirst()).toMatchObject({
      dueDate: null,
      dueDateTimeZone: null,
    });
  },
);

it("rejects orphaned and invalid zones and clamps to a later start on the same local day", async () => {
  const { request, projectId } = await fixture();
  const created = await request("POST", projectId, {
    ...fields,
    dueDateTimeZone: null,
  });
  const { id } = await created.json();
  for (const body of [
    { dueDateTimeZone: zone },
    { dueDate: "2026-03-08", dueDateTimeZone: "Unknown/Zone" },
    { dueDate: "2026-03-08", dueDateTimeZone: "+05:00" },
    { dueDate: "2026-03-08", dueDateTimeZone: "-08" },
    { dueDate: "2026-03-08", dueDateTimeZone: "SystemV/EST5EDT" },
    { dueDate: "2026-02-29", dueDateTimeZone: zone },
    { dueDate: "2011-12-30", dueDateTimeZone: "Pacific/Apia" },
  ]) {
    expect((await request("PATCH", id, body)).status).toBe(400);
  }
  const startDate = "2026-03-09T03:00:00.000Z";
  const changed = await request("PATCH", id, {
    startDate,
    dueDate: "2026-03-08",
    dueDateTimeZone: zone,
  });
  expect(await changed.json()).toMatchObject({
    startDate,
    dueDate: startDate,
    dueDateTimeZone: zone,
  });
  const copy = await request("POST", `duplicate/${id}`, {});
  expect(await copy.json()).toMatchObject({
    dueDate: startDate,
    dueDateTimeZone: zone,
  });
});

it("round-trips an imported calendar day and a non-midnight instant without guessing a zone", async () => {
  const { request, projectId } = await fixture();
  const tasks = [
    { ...fields, dueDate: "2026-04-06", dueDateTimeZone: "Asia/Bangkok" },
    { ...fields, dueDate: "2026-04-05T17:00:00.000Z" },
    { ...fields, dueDate: "2026-04-06", dueDateTimeZone: "Unknown/Zone" },
  ];
  const imported = await request("POST", `import/${projectId}`, { tasks });
  expect(await imported.json()).toMatchObject({
    results: {
      successful: 2,
      failed: 1,
      tasks: [
        { success: true },
        { success: true },
        { success: false, error: "Unknown dueDateTimeZone" },
      ],
    },
  });
  const exported = await request("GET", `export/${projectId}`);
  const { tasks: saved } = await exported.json();
  const dueDate = "2026-04-05T17:00:00.000Z";
  expect(saved).toMatchObject([
    { dueDate, dueDateTimeZone: "Asia/Bangkok" },
    { dueDate, dueDateTimeZone: null },
  ]);
  const restored = await request("POST", `import/${projectId}`, {
    tasks: saved,
  });
  expect(await restored.json()).toMatchObject({ results: { successful: 2 } });
});
