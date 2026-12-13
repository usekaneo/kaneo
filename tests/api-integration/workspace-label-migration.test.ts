import { readFileSync } from "node:fs";
import { sql } from "drizzle-orm";
import { beforeEach, expect, it } from "vite-plus/test";
import db, { schema } from "../../apps/api/src/database";
import { resetTestDatabase } from "./helpers/database";
import {
  createProjectFixture,
  createWorkspaceMember,
} from "./helpers/fixtures";

const migration = readFileSync(
  new URL(
    "../../apps/api/drizzle/0081_reconcile_253_maintenance.sql",
    import.meta.url,
  ),
  "utf8",
);

beforeEach(resetTestDatabase);

it("links existing catalog copies without promoting provider rows or widening a pending deletion", async () => {
  const { workspace } = await createWorkspaceMember();
  const foreign = await createWorkspaceMember();
  const localProject = await createProjectFixture({
    workspaceId: workspace.id,
  });
  const foreignProject = await createProjectFixture({
    workspaceId: foreign.workspace.id,
  });
  const [local, late, other] = await db
    .insert(schema.taskTable)
    .values(
      [localProject.project, localProject.project, foreignProject.project].map(
        (project, index) => ({
          projectId: project.id,
          title: "Test",
          number: index + 1,
        }),
      ),
    )
    .returning();
  const defaults = { workspaceId: workspace.id, name: "Bug", color: "red" };
  const boundary = new Date("2026-01-01T00:00:00Z");
  await db.insert(schema.labelTable).values([
    { ...defaults, id: "catalog" },
    { ...defaults, id: "linked", taskId: local.id, color: "blue" },
    { ...defaults, id: "provider", taskId: local.id, name: "Private" },
    { ...defaults, id: "wrong-workspace", taskId: other.id },
    {
      ...defaults,
      id: "during",
      name: "Old",
      taskId: local.id,
      createdAt: boundary,
    },
    {
      ...defaults,
      id: "late",
      name: "Old",
      taskId: late.id,
      createdAt: new Date(boundary.getTime() + 1),
    },
    // The guard rejects new assignments once the root is marked.
    { ...defaults, id: "deleting", name: "Old", deletionStartedAt: boundary },
  ]);

  await db.transaction(async (tx) => {
    await tx.execute(sql`ALTER TABLE "label" DROP COLUMN "workspace_label_id"`);
    await tx.execute(sql.raw(migration));
    const rows = await tx.select().from(schema.labelTable);
    expect(
      Object.fromEntries(rows.map((row) => [row.id, row.workspaceLabelId])),
    ).toEqual({
      catalog: null,
      linked: "catalog",
      provider: null,
      "wrong-workspace": null,
      deleting: null,
      during: "deleting",
      late: null,
    });
    expect(rows.find((row) => row.id === "linked")?.color).toBe("blue");

    // On a 2.53 upgrade, null links already distinguish provider-only rows.
    await tx.insert(schema.labelTable).values({
      ...defaults,
      id: "same-name-provider",
      taskId: late.id,
    });
    await tx.execute(sql.raw(migration));
    const provider = await tx.query.labelTable.findFirst({
      where: (label, { eq }) => eq(label.id, "same-name-provider"),
    });
    expect(provider?.workspaceLabelId).toBeNull();
  });
});
