import { fileURLToPath } from "node:url";
import { sql } from "drizzle-orm";
import { beforeEach, expect, it } from "vite-plus/test";
import db from "../../apps/api/src/database";
import { migrateNotificationPreferencesSchema } from "../../apps/api/src/utils/migrate-notification-preferences-schema";
import { resetTestDatabase } from "./helpers/database";
import {
  createProjectFixture,
  createWorkspaceMember,
} from "./helpers/fixtures";

const folder = fileURLToPath(
  new URL("../../apps/api/drizzle/", import.meta.url),
);

beforeEach(resetTestDatabase);

it.each([
  ["0022", 1774944216644, false, false],
  ["0023", 1775215568801, true, false],
  ["0024", 1775215568802, true, false],
  ["0024 with existing project key", 1775215568802, true, true],
])(
  "restores notification tables only when Drizzle would skip them after %s",
  async (_, latest, skipped, hasProjectKey) => {
    const rollback = new Error("restore test schema");
    await expect(
      db.transaction(async (tx) => {
        await tx.execute(sql`
      DROP TABLE user_notification_workspace_project, user_notification_workspace_rule, user_notification_preference;
    `);
        if (!hasProjectKey)
          await tx.execute(
            sql`ALTER TABLE project DROP CONSTRAINT project_workspace_id_id_unique CASCADE`,
          );
        await tx.execute(sql`
      DELETE FROM drizzle.__drizzle_migrations
      WHERE created_at > ${latest} OR created_at IN (1775156843372, 1775102400000)
    `);
        await migrateNotificationPreferencesSchema(tx, folder);
        await migrateNotificationPreferencesSchema(tx, folder);
        const { rows } = await tx.execute(sql`
      SELECT count(*)::int AS applied,
        to_regclass('public.user_notification_workspace_project') IS NOT NULL AS present
      FROM drizzle.__drizzle_migrations WHERE created_at IN (1775156843372, 1775102400000)
    `);
        expect(rows).toEqual([{ applied: skipped ? 2 : 0, present: skipped }]);
        if (skipped) {
          await tx.execute(sql`
        CREATE INDEX notification_project_test ON user_notification_workspace_project (workspace_id, project_id)
      `);
        }
        throw rollback;
      }),
    ).rejects.toBe(rollback);
  },
);

it.each(["project", "rule"])(
  "keeps existing preferences and removes selections with their %s after a partial upgrade",
  async (deleted) => {
    const { user, workspace } = await createWorkspaceMember();
    const { project } = await createProjectFixture({
      workspaceId: workspace.id,
    });
    const rollback = new Error("restore test schema");
    await expect(
      db.transaction(async (tx) => {
        await tx.execute(sql`
      DROP TABLE user_notification_workspace_project, user_notification_workspace_rule;
      ALTER TABLE project DROP CONSTRAINT project_workspace_id_id_unique CASCADE;
      DELETE FROM drizzle.__drizzle_migrations
        WHERE created_at > 1775215568802 OR created_at IN (1775156843372, 1775102400000)
    `);
        await tx.execute(sql`INSERT INTO user_notification_preference (id, user_id, ntfy_token)
      VALUES ('prefs', ${user.id}, 'enc:v1:fixture')`);
        await migrateNotificationPreferencesSchema(tx, folder);
        await migrateNotificationPreferencesSchema(tx, folder);
        await tx.execute(sql`INSERT INTO user_notification_workspace_rule (id, user_id, workspace_id)
      VALUES ('rule', ${user.id}, ${workspace.id})`);
        await tx.execute(sql`INSERT INTO user_notification_workspace_project (id, workspace_rule_id, workspace_id, project_id)
      VALUES ('selection', 'rule', ${workspace.id}, ${project.id})`);
        if (deleted === "project")
          await tx.execute(sql`DELETE FROM project WHERE id = ${project.id}`);
        else
          await tx.execute(
            sql`DELETE FROM user_notification_workspace_rule WHERE id = 'rule'`,
          );
        expect(
          (
            await tx.execute(
              sql`SELECT id FROM user_notification_workspace_project`,
            )
          ).rows,
        ).toEqual([]);
        expect(
          (
            await tx.execute(
              sql`SELECT ntfy_token FROM user_notification_preference`,
            )
          ).rows,
        ).toEqual([{ ntfy_token: "enc:v1:fixture" }]);
        throw rollback;
      }),
    ).rejects.toBe(rollback);
  },
);

it("leaves healthy notification tables available to readers during startup", async () => {
  await db.transaction(async (tx) => {
    await migrateNotificationPreferencesSchema(tx, folder);
    const { rows } = await tx.execute(sql`
      SELECT relation::regclass::text AS name
      FROM pg_locks WHERE pid = pg_backend_pid() AND mode = 'AccessExclusiveLock'
        AND relation IN ('user_notification_preference'::regclass,
          'user_notification_workspace_rule'::regclass, 'user_notification_workspace_project'::regclass)
    `);
    expect(rows).toEqual([]);
  });
});

it("keeps a legacy selection for a deleted project without accepting new dangling selections", async () => {
  const { user, workspace } = await createWorkspaceMember();
  const rollback = new Error("restore test schema");
  await expect(
    db.transaction(async (tx) => {
      await tx.execute(
        sql`ALTER TABLE project DROP CONSTRAINT project_workspace_id_id_unique CASCADE`,
      );
      await tx.execute(sql`INSERT INTO user_notification_workspace_rule (id, user_id, workspace_id)
      VALUES ('rule', ${user.id}, ${workspace.id})`);
      await tx.execute(sql`INSERT INTO user_notification_workspace_project (id, workspace_rule_id, workspace_id, project_id)
      VALUES ('legacy', 'rule', ${workspace.id}, 'deleted')`);
      await migrateNotificationPreferencesSchema(tx, folder);
      await migrateNotificationPreferencesSchema(tx, folder);
      expect(
        (
          await tx.execute(
            sql`SELECT id FROM user_notification_workspace_project`,
          )
        ).rows,
      ).toEqual([{ id: "legacy" }]);
      await expect(
        tx.transaction(async (write) => {
          await write.execute(sql`INSERT INTO user_notification_workspace_project (id, workspace_rule_id, workspace_id, project_id)
        VALUES ('new', 'rule', ${workspace.id}, 'missing')`);
        }),
      ).rejects.toMatchObject({ cause: { code: "23503" } });
      throw rollback;
    }),
  ).rejects.toBe(rollback);
});
