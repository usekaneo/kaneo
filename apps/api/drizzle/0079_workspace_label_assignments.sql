ALTER TABLE "label" ADD COLUMN "workspace_label_id" text;--> statement-breakpoint
-- Preserve the existing catalog's assignments without publishing task-only labels.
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
--> statement-breakpoint
ALTER TABLE "label" ADD CONSTRAINT "label_workspace_label_id_label_id_fk" FOREIGN KEY ("workspace_label_id") REFERENCES "public"."label"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "label_workspace_label_id_idx" ON "label" USING btree ("workspace_label_id","created_at","id") WHERE "label"."workspace_label_id" is not null;
