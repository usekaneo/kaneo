import { sql } from "drizzle-orm";
import { beforeEach, expect, it, vi } from "vite-plus/test";
import db, { getDatabasePool, schema } from "../../apps/api/src/database";
import { seedDefaultWorkspaceRoles } from "../../apps/api/src/utils/seed-default-workspace-roles";
import { defaultRolePayloads } from "../../packages/permissions/src";
import { resetTestDatabase } from "./helpers/database";

beforeEach(resetTestDatabase);

it("fills missing defaults across concurrent starts without changing existing roles", async () => {
  const workspaces = ["edited", "empty"];
  await db.insert(schema.workspaceTable).values(
    workspaces.map((id) => ({
      id,
      name: id,
      slug: id,
      createdAt: new Date(),
    })),
  );
  const existing = await db
    .insert(schema.workspaceRoleTable)
    .values([
      { workspaceId: "edited", role: "member", permission: "{}" },
      { workspaceId: "edited", role: "auditor", permission: "{}" },
    ])
    .returning();

  await Promise.all([seedDefaultWorkspaceRoles(), seedDefaultWorkspaceRoles()]);

  const roles = await db.select().from(schema.workspaceRoleTable);
  expect(roles).toHaveLength(7);
  expect(roles).toEqual(expect.arrayContaining(existing));
  for (const workspaceId of workspaces) {
    for (const role of ["viewer", "member", "admin"] as const) {
      if (workspaceId === "edited" && role === "member") continue;
      expect(roles).toContainEqual(
        expect.objectContaining({
          workspaceId,
          role,
          id: expect.stringMatching(/^[a-z][a-z0-9]{23}$/),
          permission: JSON.stringify(defaultRolePayloads[role]),
        }),
      );
    }
  }
});

it("backfills multiple batches and reads no workspace or role rows on restart", async () => {
  await db.execute(sql`
    INSERT INTO workspace (id, name, slug, created_at)
    SELECT i::text, i::text, i::text, now() FROM generate_series(1, 334) AS i
  `);
  await seedDefaultWorkspaceRoles();
  expect(await db.$count(schema.workspaceRoleTable)).toBe(1002);

  const queries = vi.spyOn(getDatabasePool(), "query");
  await seedDefaultWorkspaceRoles();

  // The only returned row should be the table-existence check.
  expect(queries.mock.calls.length).toBe(2);
  expect(queries.mock.settledResults).toMatchObject([
    { value: { command: "SELECT", rowCount: 1 } },
    { value: { command: "SELECT", rowCount: 0 } },
  ]);
});

it("skips the backfill when the role table is absent", async () => {
  await db.execute(
    sql`ALTER TABLE workspace_role RENAME TO saved_workspace_role`,
  );
  try {
    await expect(seedDefaultWorkspaceRoles()).resolves.toBeUndefined();
  } finally {
    await db.execute(
      sql`ALTER TABLE saved_workspace_role RENAME TO workspace_role`,
    );
  }
});
