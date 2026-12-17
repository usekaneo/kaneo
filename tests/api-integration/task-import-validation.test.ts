import { eq } from "drizzle-orm";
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

it("reports invalid import rows without silently changing dates or dropping valid tasks", async () => {
  const { user, workspace } = await createWorkspaceMember({ role: "owner" });
  const { project } = await createProjectFixture({ workspaceId: workspace.id });
  mockAuthenticatedSession(user);
  const { app } = createApp();
  const response = await app.request(`/api/task/import/${project.id}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      tasks: [
        { title: "Bad day", dueDate: "2026-02-29" },
        { title: "Bad start", startDate: "2024-04-31T00:00:00Z" },
        { title: "Backwards", startDate: "2024-03-01", dueDate: "2024-02-29" },
        { title: "   " },
        { title: "OK", startDate: null, dueDate: "2024-02-29T23:00:00-02:00" },
      ].map((item) => ({ status: "planned", ...item })),
    }),
  });
  expect(response.status).toBe(200);
  const { results } = await response.json();
  expect(results).toMatchObject({ successful: 1, failed: 4, total: 5 });
  expect(results.tasks).toMatchObject([
    { success: false, error: expect.stringMatching(/dueDate/) },
    { success: false, error: expect.stringMatching(/startDate/) },
    { success: false, error: expect.stringMatching(/Start date/) },
    { success: false, error: expect.stringMatching(/title/i) },
    { success: true },
  ]);
  const imported = await db
    .select()
    .from(schema.taskTable)
    .where(eq(schema.taskTable.projectId, project.id));
  expect(imported).toMatchObject([
    { title: "OK", dueDate: new Date("2024-03-01T01:00:00Z") },
  ]);
});
