import { getTableName, sql } from "drizzle-orm";
import { readMigrationFiles } from "drizzle-orm/migrator";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { getTableConfig } from "drizzle-orm/pg-core";
import {
  userNotificationPreferenceTable,
  userNotificationWorkspaceProjectTable,
  userNotificationWorkspaceRuleTable,
} from "../database/schema";

// Drizzle compares timestamps, not journal positions. On an installation at
// 0023 or 0024 it skips 0025 and 0026, then 0029 indexes a missing table.
const deviceCodeMigration = 1775215568801;
const preferencesMigration = 1775156843372;
const secretsMigration = 1775102400000;
const supportingIndexesMigration = 1778000000000;

export async function migrateNotificationPreferencesSchema<
  T extends Record<string, unknown>,
>(db: NodePgDatabase<T>, migrationsFolder: string) {
  const journal = await db.execute(sql`
    SELECT to_regclass('drizzle.__drizzle_migrations') IS NOT NULL AS present
  `);
  if (!journal.rows[0]?.present) return;

  await db.transaction(async (tx) => {
    const history = await tx.execute(sql`
      SELECT max(created_at) AS latest,
        to_regclass('public.project_workspace_id_id_unique') IS NOT NULL AS project_key,
        NOT bool_or(created_at IN (${preferencesMigration}, ${secretsMigration})) AND
        to_regclass('public.user_notification_preference') IS NULL AND
        to_regclass('public.user_notification_workspace_rule') IS NULL AND
        to_regclass('public.user_notification_workspace_project') IS NULL AS missing
      FROM drizzle.__drizzle_migrations
    `);
    const latest = Number(history.rows[0]?.latest);
    if (latest < deviceCodeMigration) return;

    if (history.rows[0]?.missing && latest < supportingIndexesMigration) {
      // Replay the original definitions, including composite foreign keys, only
      // on empty schemas. Existing preferences must never be cleared on startup.
      for (const migration of readMigrationFiles({ migrationsFolder })) {
        if (
          migration.folderMillis !== preferencesMigration &&
          migration.folderMillis !== secretsMigration
        )
          continue;
        for (const statement of migration.sql) {
          if (
            history.rows[0].project_key &&
            statement.includes('"project_workspace_id_id_unique"')
          )
            continue;
          await tx.execute(sql.raw(statement));
        }
        await tx.execute(sql`
          INSERT INTO drizzle.__drizzle_migrations (hash, created_at)
          VALUES (${migration.hash}, ${migration.folderMillis})
        `);
      }
      return;
    }

    // Even ADD COLUMN IF NOT EXISTS locks out readers. Inspect the catalog
    // first so normal restarts do not take exclusive locks on live tables.
    const tables = [
      userNotificationPreferenceTable,
      userNotificationWorkspaceRuleTable,
      userNotificationWorkspaceProjectTable,
    ].map(getTableConfig);
    const names = sql.join(
      tables.map((table) => sql`${table.name}`),
      sql`, `,
    );
    const existing = await tx.execute<{ name: string }>(sql`
      SELECT table_name || '.' || column_name AS name FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name IN (${names})
      UNION ALL SELECT indexname FROM pg_indexes
        WHERE schemaname = 'public' AND tablename IN (${names})
      UNION ALL SELECT conname FROM pg_constraint
        WHERE connamespace = 'public'::regnamespace AND contype = 'f'
          AND conrelid IN (SELECT oid FROM pg_class WHERE relname IN (${names}))
    `);
    const present = new Set(existing.rows.map((row) => row.name));
    const has = (name: string | undefined) =>
      name !== undefined && present.has(name);
    // PostgreSQL truncates Drizzle's generated ASCII constraint names at 63 bytes.
    const missingKeys = tables
      .flatMap((table) => table.foreignKeys)
      .filter((key) => !present.has(key.getName().slice(0, 63)));
    if (
      history.rows[0]?.project_key &&
      !missingKeys.length &&
      tables.every(
        (table) =>
          table.columns.every(
            (column) =>
              present.has(`${table.name}.${column.name}`) &&
              (!column.isUnique || has(column.uniqueName)),
          ) &&
          table.uniqueConstraints.every((key) => has(key.getName())) &&
          table.indexes.every((index) => has(index.config.name)),
      )
    )
      return;

    // Some installations have only part of the schema. Repair in place.
    await tx.execute(sql`
      CREATE TABLE IF NOT EXISTS "user_notification_preference" (
        "id" text PRIMARY KEY NOT NULL,
        "user_id" text NOT NULL
      );
      ALTER TABLE "user_notification_preference"
      ADD COLUMN IF NOT EXISTS "email_enabled" boolean DEFAULT false NOT NULL,
      ADD COLUMN IF NOT EXISTS "ntfy_enabled" boolean DEFAULT false NOT NULL,
      ADD COLUMN IF NOT EXISTS "ntfy_server_url" text,
      ADD COLUMN IF NOT EXISTS "ntfy_topic" text,
      ADD COLUMN IF NOT EXISTS "ntfy_token" text,
      ADD COLUMN IF NOT EXISTS "gotify_enabled" boolean DEFAULT false NOT NULL,
      ADD COLUMN IF NOT EXISTS "gotify_server_url" text,
      ADD COLUMN IF NOT EXISTS "gotify_token" text,
      ADD COLUMN IF NOT EXISTS "webhook_enabled" boolean DEFAULT false NOT NULL,
      ADD COLUMN IF NOT EXISTS "webhook_url" text,
      ADD COLUMN IF NOT EXISTS "webhook_secret" text,
      ADD COLUMN IF NOT EXISTS "task_assignment_enabled" boolean DEFAULT true NOT NULL,
      ADD COLUMN IF NOT EXISTS "task_comment_enabled" boolean DEFAULT true NOT NULL,
      ADD COLUMN IF NOT EXISTS "task_status_change_enabled" boolean DEFAULT true NOT NULL,
      ADD COLUMN IF NOT EXISTS "due_date_reminder_enabled" boolean DEFAULT true NOT NULL,
      ADD COLUMN IF NOT EXISTS "due_date_reminder_lead_time_minutes" integer DEFAULT 1440 NOT NULL,
      ADD COLUMN IF NOT EXISTS "created_at" timestamp DEFAULT (now() AT TIME ZONE 'utc') NOT NULL,
      ADD COLUMN IF NOT EXISTS "updated_at" timestamp DEFAULT (now() AT TIME ZONE 'utc') NOT NULL;
    `);

    await tx.execute(sql`
      CREATE TABLE IF NOT EXISTS "user_notification_workspace_rule" (
        "id" text PRIMARY KEY NOT NULL,
        "user_id" text NOT NULL,
        "workspace_id" text NOT NULL
      );
      ALTER TABLE "user_notification_workspace_rule"
      ADD COLUMN IF NOT EXISTS "is_active" boolean DEFAULT true NOT NULL,
      ADD COLUMN IF NOT EXISTS "email_enabled" boolean DEFAULT false NOT NULL,
      ADD COLUMN IF NOT EXISTS "ntfy_enabled" boolean DEFAULT false NOT NULL,
      ADD COLUMN IF NOT EXISTS "gotify_enabled" boolean DEFAULT false NOT NULL,
      ADD COLUMN IF NOT EXISTS "webhook_enabled" boolean DEFAULT false NOT NULL,
      ADD COLUMN IF NOT EXISTS "project_mode" text DEFAULT 'all' NOT NULL,
      ADD COLUMN IF NOT EXISTS "created_at" timestamp DEFAULT (now() AT TIME ZONE 'utc') NOT NULL,
      ADD COLUMN IF NOT EXISTS "updated_at" timestamp DEFAULT (now() AT TIME ZONE 'utc') NOT NULL;
    `);

    await tx.execute(sql`
      CREATE TABLE IF NOT EXISTS "user_notification_workspace_project" (
        "id" text PRIMARY KEY NOT NULL,
        "workspace_id" text NOT NULL,
        "workspace_rule_id" text NOT NULL,
        "project_id" text NOT NULL
      );
      ALTER TABLE "user_notification_workspace_project"
      ADD COLUMN IF NOT EXISTS "created_at" timestamp DEFAULT (now() AT TIME ZONE 'utc') NOT NULL,
      ADD COLUMN IF NOT EXISTS "updated_at" timestamp DEFAULT (now() AT TIME ZONE 'utc') NOT NULL;
    `);

    await tx.execute(sql`
      CREATE UNIQUE INDEX IF NOT EXISTS "user_notification_preference_user_id_unique"
      ON "user_notification_preference" ("user_id");
      CREATE UNIQUE INDEX IF NOT EXISTS "user_notification_workspace_rule_user_workspace_unique"
      ON "user_notification_workspace_rule" ("user_id", "workspace_id");
      CREATE UNIQUE INDEX IF NOT EXISTS "user_notification_workspace_rule_workspace_id_id_unique"
      ON "user_notification_workspace_rule" ("workspace_id", "id");
      CREATE UNIQUE INDEX IF NOT EXISTS "user_notification_workspace_project_rule_project_unique"
      ON "user_notification_workspace_project" ("workspace_rule_id", "project_id");
      CREATE INDEX IF NOT EXISTS "user_notification_workspace_rule_userId_idx"
      ON "user_notification_workspace_rule" ("user_id");
      CREATE INDEX IF NOT EXISTS "user_notification_workspace_rule_workspaceId_idx"
      ON "user_notification_workspace_rule" ("workspace_id");
      CREATE INDEX IF NOT EXISTS "user_notification_workspace_project_ruleId_idx"
      ON "user_notification_workspace_project" ("workspace_rule_id");
      CREATE INDEX IF NOT EXISTS "user_notification_workspace_project_projectId_idx"
      ON "user_notification_workspace_project" ("project_id");
    `);

    if (!history.rows[0]?.project_key) {
      await tx.execute(sql`
        ALTER TABLE "project" ADD CONSTRAINT "project_workspace_id_id_unique" UNIQUE ("workspace_id", "id")
      `);
    }

    if (latest >= supportingIndexesMigration) {
      // On older installs 0029 still needs to create these itself.
      await tx.execute(sql`
        CREATE INDEX IF NOT EXISTS "user_notification_workspace_project_workspaceId_projectId_idx"
        ON "user_notification_workspace_project" ("workspace_id", "project_id");
        CREATE INDEX IF NOT EXISTS "unwp_workspaceId_workspaceRuleId_idx"
        ON "user_notification_workspace_project" ("workspace_id", "workspace_rule_id");
      `);
    }
    for (const key of missingKeys) {
      const { columns, foreignTable, foreignColumns } = key.reference();
      const addKey = sql`
        ALTER TABLE ${sql.identifier(getTableName(key.table))} ADD CONSTRAINT ${sql.identifier(key.getName())}
        FOREIGN KEY (${sql.join(
          columns.map((column) => sql.identifier(column.name)),
          sql`, `,
        )})
        REFERENCES "public".${sql.identifier(getTableName(foreignTable))} (${sql.join(
          foreignColumns.map((column) => sql.identifier(column.name)),
          sql`, `,
        )})
        ON DELETE CASCADE ON UPDATE CASCADE
      `;
      // Drift may have left orphaned selections. Preserve them while enforcing
      // the constraint for future writes and deletions.
      await tx.execute(sql`
        DO $$ BEGIN
          ${addKey};
        EXCEPTION WHEN foreign_key_violation THEN
          ${addKey} NOT VALID;
        END $$;
      `);
    }
  });
}
