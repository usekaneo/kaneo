import { createHash } from "node:crypto";
import { eq, sql } from "drizzle-orm";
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

it("checks a compact 10,001-row precondition in the requested project without raising write limits", async () => {
  const { user, workspace } = await createWorkspaceMember();
  const { project } = await createProjectFixture({ workspaceId: workspace.id });
  const other = await createProjectFixture({ workspaceId: workspace.id });
  mockAuthenticatedSession(user);
  const { app } = createApp();
  const { rows } = await db.execute<{
    id: string;
    position: number | null;
    status: string;
  }>(sql`
    INSERT INTO task (id, project_id, title, number, status, position)
    SELECT 'large-' || n, ${project.id}, 'Card', n,
      CASE WHEN n = 1 THEN 'archived' ELSE 'planned' END, n * 2
    FROM generate_series(1,10001) n
    RETURNING id, position, status
  `);
  const expectedTasks = {
    statuses: ["planned", "archived"],
    count: rows.length,
    sha256: createHash("sha256")
      .update(
        rows
          .map(({ id, position, status }) =>
            JSON.stringify([id, position, status]),
          )
          .sort()
          .join("\n"),
      )
      .digest("hex"),
  };
  const submit = (extra: Record<string, unknown> = {}) =>
    app.request("/api/task/reorder", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "http://localhost:5173",
      },
      body: JSON.stringify({
        projectId: project.id,
        tasks: [{ id: "large-2", position: 3, status: "archived" }],
        expectedTasks,
        ...extra,
      }),
    });
  expect((await submit({ expectedTasks: rows })).status).toBe(400);
  expect((await submit({ tasks: rows })).status).toBe(400);
  expect(
    (await submit({ expectedTasks: { ...expectedTasks, sha256: "" } })).status,
  ).toBe(400);
  // A concurrent insert, status change, or position edit elsewhere in the
  // affected groups must invalidate the entire move.
  const [inserted] = await db
    .insert(schema.taskTable)
    .values({
      projectId: project.id,
      number: 10002,
      title: "New",
      status: "archived",
    })
    .returning();
  expect((await submit()).status).toBe(409);
  await db.delete(schema.taskTable).where(eq(schema.taskTable.id, inserted.id));
  const remote = eq(schema.taskTable.id, "large-10001");
  await db.update(schema.taskTable).set({ status: "archived" }).where(remote);
  expect((await submit()).status).toBe(409);
  await db
    .update(schema.taskTable)
    .set({ status: "planned", position: null })
    .where(remote);
  expect((await submit()).status).toBe(409);
  const moved = eq(schema.taskTable.id, "large-2");
  expect(await db.query.taskTable.findFirst({ where: moved })).toMatchObject({
    status: "planned",
    position: 4,
  });
  await db.update(schema.taskTable).set({ position: 20002 }).where(remote);
  await db.insert(schema.taskTable).values({
    projectId: other.project.id,
    number: 1,
    title: "Unrelated",
    status: "planned",
  });
  await db
    .update(schema.taskTable)
    .set({ title: "Edited concurrently" })
    .where(moved);
  expect((await submit()).status).toBe(200);
  expect(await db.query.taskTable.findFirst({ where: moved })).toMatchObject({
    status: "archived",
    position: 3,
    title: "Edited concurrently",
    columnId: null,
  });
  expect((await submit()).status).toBe(409);
});
