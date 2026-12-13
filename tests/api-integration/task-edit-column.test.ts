import { eq } from "drizzle-orm";
import { beforeEach, expect, it, vi } from "vite-plus/test";
import db, { schema } from "../../apps/api/src/database";
import { createApp } from "../../apps/api/src/index";
import { mockAuthenticatedSession } from "./helpers/auth";
import { resetTestDatabase } from "./helpers/database";
import {
  createProjectFixture,
  createWorkspaceMember,
} from "./helpers/fixtures";

vi.mock("../../apps/api/src/events", async (original) => ({
  ...(await original<object>()),
  publishEvent: vi.fn(async () => undefined),
}));

beforeEach(async () => {
  await resetTestDatabase();
  vi.clearAllMocks();
});

const startDate = "2026-03-04T12:00:00.000Z";

async function setup() {
  const { user, workspace } = await createWorkspaceMember();
  const { project, columns } = await createProjectFixture({
    workspaceId: workspace.id,
  });
  mockAuthenticatedSession(user);
  const { app } = createApp();
  const [legacy] = await db
    .insert(schema.columnTable)
    .values({
      projectId: project.id,
      slug: columns.todo.slug,
      name: "Legacy",
      position: 99,
    })
    .returning();
  const [task] = await db
    .insert(schema.taskTable)
    .values({
      projectId: project.id,
      title: "Keep my column",
      status: legacy.slug,
      columnId: legacy.id,
      position: 1,
    })
    .returning();

  const edit = (route: string, status = task.status) => {
    const body =
      route === "full"
        ? {
            title: task.title,
            priority: task.priority,
            position: task.position,
            projectId: project.id,
            startDate,
            status,
          }
        : { status };
    return app.request(
      `/api/task/${route === "status" ? "status/" : ""}${task.id}`,
      {
        method: route === "patch" ? "PATCH" : "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      },
    );
  };
  const read = () =>
    db.query.taskTable.findFirst({ where: eq(schema.taskTable.id, task.id) });
  return { task, edit, read, columns, workspace };
}

it.each(["full", "status", "patch"])(
  "keeps the saved column on a %s edit that repeats a duplicate slug",
  async (route) => {
    const { task, edit, read } = await setup();
    const response = await edit(route);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ columnId: task.columnId });
    expect(await read()).toMatchObject({
      columnId: task.columnId,
      startDate: route === "full" ? new Date(startDate) : null,
    });
  },
);

it("rejects a move to an ambiguous slug without saving the other edits", async () => {
  const { task, edit, read, columns } = await setup();
  expect((await edit("status", columns.done.slug)).status).toBe(200);
  expect((await edit("full", task.status)).status).toBe(409);
  expect(await read()).toMatchObject({
    status: columns.done.slug,
    columnId: columns.done.id,
    startDate: null,
  });
});

it("only repairs a missing column when the destination is unique", async () => {
  const { task, edit, read, columns } = await setup();
  await db
    .update(schema.taskTable)
    .set({ columnId: null })
    .where(eq(schema.taskTable.id, task.id));
  expect((await edit("status")).status).toBe(409);
  expect((await read())?.columnId).toBeNull();

  await db
    .update(schema.taskTable)
    .set({ status: columns.done.slug })
    .where(eq(schema.taskTable.id, task.id));
  expect((await edit("full", columns.done.slug)).status).toBe(200);
  expect((await read())?.columnId).toBe(columns.done.id);
});

it("does not use a saved column from another project to resolve a duplicate", async () => {
  const { task, edit, read, workspace } = await setup();
  const other = await createProjectFixture({ workspaceId: workspace.id });
  await db
    .update(schema.taskTable)
    .set({ columnId: other.columns.todo.id })
    .where(eq(schema.taskTable.id, task.id));
  expect((await edit("full")).status).toBe(409);
  expect((await read())?.startDate).toBeNull();
});

it("keeps a planned task virtual when a legacy column shares its slug", async () => {
  const { task, edit, read } = await setup();
  expect((await edit("status", "planned")).status).toBe(200);
  await db.insert(schema.columnTable).values({
    projectId: task.projectId,
    name: "Legacy planned",
    slug: "planned",
    position: 100,
  });
  expect((await edit("full", "planned")).status).toBe(200);
  expect((await read())?.columnId).toBeNull();
  expect((await edit("status", "archived")).status).toBe(200);
  expect((await edit("status", "planned")).status).toBe(409);
  expect((await edit("status", "unknown")).status).toBe(400);
  expect((await read())?.status).toBe("archived");
});
