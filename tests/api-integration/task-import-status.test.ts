import { asc, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vite-plus/test";
import db, { schema } from "../../apps/api/src/database";
import { createApp } from "../../apps/api/src/index";
import updateColumn from "../../apps/api/src/column/controllers/update-column";
import { mockAuthenticatedSession } from "./helpers/auth";
import { resetTestDatabase } from "./helpers/database";
import {
  createProjectFixture,
  createWorkspaceMember,
} from "./helpers/fixtures";

beforeEach(resetTestDatabase);

describe("JSON imports after column renames", () => {
  it("appends renamed and normalized statuses in file order to the original column", async () => {
    const { user, workspace } = await createWorkspaceMember({ role: "owner" });
    const { project, columns } = await createProjectFixture({
      workspaceId: workspace.id,
    });
    await updateColumn(columns.todo.id, { name: "Ready to Start" });
    mockAuthenticatedSession(user);
    const { app } = createApp();
    const importRows = async (statuses: string[]) => {
      const response = await app.request(`/api/task/import/${project.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tasks: statuses.map((status) => ({ title: status, status })),
        }),
      });
      expect(response.status).toBe(200);
      const { results } = await response.json();
      expect(results.successful).toBe(statuses.length);
      return results;
    };
    await importRows(["to-do"]);
    const results = await importRows([
      "ready-to-start",
      "Ready to Start",
      "planned",
      "unknown",
    ]);
    const imported = await db
      .select()
      .from(schema.taskTable)
      .where(eq(schema.taskTable.projectId, project.id))
      .orderBy(asc(schema.taskTable.position));
    const todo = imported.filter((task) => task.columnId === columns.todo.id);
    expect(todo).toMatchObject([
      { title: "to-do", status: "to-do" },
      { title: "ready-to-start", status: "to-do" },
      { title: "Ready to Start", status: "to-do" },
    ]);
    expect(new Set(todo.map((task) => task.position)).size).toBe(todo.length);
    for (const title of ["planned", "unknown"]) {
      expect(imported.find((task) => task.title === title)).toMatchObject({
        status: "planned",
        columnId: null,
      });
    }
    expect(
      results.tasks.find(
        (entry: { task: { title: string } }) => entry.task.title === "unknown",
      ).warnings,
    ).toEqual(['Unknown status "unknown" mapped to "planned"']);
  });
});
