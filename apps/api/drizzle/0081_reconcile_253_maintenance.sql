-- The 2.53 maintenance branch used its own 0077–0080 before main's 0079.
-- Use the existing columns as markers for one-time backfills on either path.
DO $auth_lifetimes$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_attribute WHERE attrelid = 'public.apikey'::regclass
      AND attname = 'rate_limit_window_start' AND NOT attisdropped
  ) THEN
    ALTER TABLE "apikey" ADD COLUMN "rate_limit_window_start" timestamp;
    UPDATE "apikey" SET "rate_limit_window_start" = "last_request"
      WHERE "rate_limit_enabled" AND "last_request" IS NOT NULL;

    -- Stable 0077 already gave live registrations a renewal period beyond any
    -- existing 30-day token. Never extend those again or revive expired IDs.
    IF NOT EXISTS (
      SELECT 1 FROM drizzle.__drizzle_migrations WHERE created_at = 1795887239166
    ) THEN
      UPDATE "mcp_oauth_state"
      SET "expires_at" = (now() AT TIME ZONE 'UTC') + interval '37 days'
      WHERE "kind" = 'client'
        AND "expires_at" > (now() AT TIME ZONE 'UTC')
        AND "expires_at" < (now() AT TIME ZONE 'UTC') + interval '37 days';
    END IF;
  END IF;
END;
$auth_lifetimes$;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "detached_github_issue" (
  "task_id" text NOT NULL,
  "repository_id" text NOT NULL,
  "issue_number" text NOT NULL,
  "created_from" text,
  "paused" boolean DEFAULT false NOT NULL,
  CONSTRAINT "detached_github_issue_task_id_repository_id_issue_number_pk" PRIMARY KEY("task_id","repository_id","issue_number"),
  CONSTRAINT "detached_github_issue_task_id_task_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."task"("id") ON DELETE cascade ON UPDATE cascade
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "detached_github_issue_repository_idx" ON "detached_github_issue" USING btree ("repository_id","issue_number");
--> statement-breakpoint
DO $label_assignments$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_attribute WHERE attrelid = 'public.label'::regclass
      AND attname = 'workspace_label_id' AND NOT attisdropped
  ) THEN
    ALTER TABLE "label" ADD COLUMN "workspace_label_id" text;
    -- Once this column exists, a null link can mean a provider-only label
    -- whose name happens to match a later workspace definition.
    UPDATE "label" AS assignment
    SET "workspace_label_id" = definition.id
    FROM "label" AS definition, "task" AS task, "project" AS project
    WHERE definition.task_id IS NULL
      AND definition.workspace_id = assignment.workspace_id
      AND definition.name = assignment.name
      AND task.id = assignment.task_id
      AND project.id = task.project_id
      AND project.workspace_id = definition.workspace_id
      -- A task label may predate the catalog entry. Issue sync can also
      -- reuse a catalog color without creating an attachment. Legacy rows
      -- carry no label origin, so leave those tasks' assignments independent.
      AND assignment.created_at >= definition.created_at
      AND NOT EXISTS (
        SELECT 1 FROM external_link AS link
        WHERE link.task_id = task.id AND link.resource_type = 'issue'
      )
      AND NOT EXISTS (
        SELECT 1 FROM detached_github_issue AS detached WHERE detached.task_id = task.id
      )
      AND NOT EXISTS (
        SELECT 1 FROM activity
        WHERE activity.task_id = task.id AND activity.external_source IN ('github', 'gitea', 'gitlab')
      )
      AND (definition.deletion_started_at IS NULL OR assignment.created_at <= definition.deletion_started_at);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conrelid = 'public.label'::regclass
      AND conname = 'label_workspace_label_id_label_id_fk'
  ) THEN
    ALTER TABLE "label" ADD CONSTRAINT "label_workspace_label_id_label_id_fk"
      FOREIGN KEY ("workspace_label_id") REFERENCES "public"."label"("id") ON DELETE set null ON UPDATE no action;
  END IF;
END;
$label_assignments$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "label_workspace_label_id_idx" ON "label" USING btree ("workspace_label_id","created_at","id") WHERE "label"."workspace_label_id" is not null;
--> statement-breakpoint
ALTER TABLE "task" ADD COLUMN IF NOT EXISTS "completed_before_archive" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
-- The old workflow is only known at the transition. Older archives stay unchecked.
CREATE OR REPLACE FUNCTION "record_task_archive_completion"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status = 'archived' THEN
    -- Older tasks may have no column ID. A shared slug is only conclusive
    -- when every matching column is final.
    NEW.completed_before_archive := (
      SELECT coalesce(bool_and(is_final), false) FROM "column"
      WHERE project_id = OLD.project_id AND slug = OLD.status
        AND (OLD.column_id IS NULL OR id = OLD.column_id)
    );
  ELSE
    NEW.completed_before_archive := false;
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
DO $task_archive$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.task'::regclass
      AND tgname = 'task_archive_completion_trigger'
  ) THEN
    CREATE TRIGGER "task_archive_completion_trigger" BEFORE UPDATE OF "status" ON "task"
      FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status
        AND (OLD.status = 'archived' OR NEW.status = 'archived'))
      EXECUTE FUNCTION "record_task_archive_completion"();
  END IF;
END;
$task_archive$;
