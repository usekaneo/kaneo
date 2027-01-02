import {
  DEFAULT_ROLE_NAMES,
  type DefaultRoleName,
  defaultRolePayloads,
} from "@kaneo/permissions";
import { sql } from "drizzle-orm";
import db, { schema } from "../database";

/**
 * Backfill the editable default roles (viewer/member/admin) for every
 * workspace that's missing them. Runs on API startup after Drizzle
 * migrations.
 *
 * These three roles used to be static (compiled into better-auth's
 * `roles` config). They were converted to DB rows so admins can override
 * them per workspace, but that means existing workspaces, which were
 * created before the switch, have no rows yet. Without this backfill,
 * better-auth's dynamic-access-control resolution would treat them as
 * having an empty permission set on existing workspaces.
 *
 * Idempotent: only inserts rows that aren't already present.
 */
export async function seedDefaultWorkspaceRoles() {
  try {
    const tableExists = await db.execute(sql`
      SELECT EXISTS (
        SELECT 1
        FROM information_schema.tables
        WHERE table_name = 'workspace_role'
      ) AS exists;
    `);

    const exists =
      tableExists.rows[0]?.exists === true ||
      tableExists.rows[0]?.exists === "t";
    if (!exists) {
      console.log(
        "🛈 workspace_role table does not exist; skipping default-role seed.",
      );
      return;
    }

    // Keep workspace IDs in Postgres. A stable insert order avoids deadlocks
    // when several API instances start together.
    const { rows: missing } = await db.execute<{
      workspaceId: string;
      role: DefaultRoleName;
    }>(sql`
      SELECT w.id AS "workspaceId", defaults.role
      FROM ${schema.workspaceTable} AS w
      CROSS JOIN unnest(${sql.param(DEFAULT_ROLE_NAMES)}::text[]) AS defaults(role)
      WHERE NOT EXISTS (
        SELECT 1 FROM ${schema.workspaceRoleTable} AS r
        WHERE r.workspace_id = w.id AND r.role = defaults.role
      )
      ORDER BY w.id, defaults.role
    `);

    const now = new Date();
    let seeded = 0;
    // Six parameters per row, well under Postgres' 65,535 bind limit.
    const BATCH_SIZE = 1000;
    for (let i = 0; i < missing.length; i += BATCH_SIZE) {
      const rows = missing
        .slice(i, i + BATCH_SIZE)
        .map(({ workspaceId, role }) => ({
          workspaceId,
          role,
          permission: JSON.stringify(defaultRolePayloads[role]),
          createdAt: now,
          updatedAt: now,
        }));
      const result = await db
        .insert(schema.workspaceRoleTable)
        .values(rows)
        .onConflictDoNothing();
      seeded += result.rowCount ?? 0;
    }
    if (seeded > 0) {
      console.log(`✅ Seeded ${seeded} default workspace role row(s).`);
    }
  } catch (error) {
    console.error("❌ Failed to seed default workspace roles:", error);
    throw error;
  }
}
