import { strict as assert } from "node:assert";
import { and, eq, isNull } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vite-plus/test";
import db, { schema } from "../../apps/api/src/database";
import importTasks from "../../apps/api/src/task/controllers/import-tasks";
import { resetTestDatabase } from "./helpers/database";
import {
  createProjectFixture,
  createWorkspaceMember,
  insertFixture,
} from "./helpers/fixtures";

beforeEach(resetTestDatabase);

async function fixture() {
  const { user, workspace } = await createWorkspaceMember({ role: "owner" });
  return {
    user,
    workspace,
    ...(await createProjectFixture({ workspaceId: workspace.id })),
  };
}

function definitions(workspaceId: string) {
  return db
    .select()
    .from(schema.labelTable)
    .where(
      and(
        eq(schema.labelTable.workspaceId, workspaceId),
        isNull(schema.labelTable.taskId),
      ),
    );
}

describe("task import labels", () => {
  it("reuses a workspace label and creates one that is missing", async () => {
    const { user, workspace, project } = await fixture();
    await insertFixture(schema.labelTable, {
      name: "Bug",
      color: "red",
      workspaceId: workspace.id,
    });

    const result = await importTasks(
      project.id,
      [
        {
          title: "Migrate",
          status: "to-do",
          labels: [
            { name: " bug " },
            { name: "Bug", color: "blue" },
            { name: "Frontend", color: "teal" },
          ],
        },
      ],
      user.id,
      { canCreateLabel: true },
    );

    expect(result.results.successful).toBe(1);
    expect(result.results.failed).toBe(0);
    expect(result.results.tasks[0]).not.toHaveProperty("warnings");
    const task = result.results.tasks[0];
    assert(task?.success);
    const assigned = await db
      .select({ name: schema.labelTable.name, color: schema.labelTable.color })
      .from(schema.labelTable)
      .where(eq(schema.labelTable.taskId, task.task.id));
    expect(assigned).toEqual([
      { name: "Bug", color: "red" },
      { name: "Frontend", color: "teal" },
    ]);
    const workspaceLabels = await definitions(workspace.id);
    expect(workspaceLabels.map((label) => label.name).sort()).toEqual([
      "Bug",
      "Frontend",
    ]);
  });

  it("skips a missing label when the caller cannot create one", async () => {
    const { user, workspace, project } = await fixture();
    const result = await importTasks(
      project.id,
      [
        {
          title: "No new labels",
          status: "to-do",
          labels: [{ name: "Frontend" }],
        },
      ],
      user.id,
    );

    expect(result.results.successful).toBe(1);
    expect(result.results.tasks[0]).toMatchObject({
      warnings: [expect.stringContaining("label:create")],
    });
    expect(await definitions(workspace.id)).toEqual([]);
  });
});
