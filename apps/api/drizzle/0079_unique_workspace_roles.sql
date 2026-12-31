-- Preserve the most recently updated role and prevent duplicate inserts during cleanup.
LOCK TABLE "workspace_role" IN SHARE ROW EXCLUSIVE MODE;--> statement-breakpoint
WITH ranked AS (
  SELECT "id", row_number() OVER (
    PARTITION BY "workspace_id", "role"
    ORDER BY "updated_at" DESC, "created_at" DESC, "id" DESC
  ) AS position
  FROM "workspace_role"
)
DELETE FROM "workspace_role" AS role
USING ranked
WHERE role."id" = ranked."id" AND ranked.position > 1;
--> statement-breakpoint
DROP INDEX IF EXISTS "workspace_role_workspaceId_idx";--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "workspace_role_workspace_id_role_uidx" ON "workspace_role" USING btree ("workspace_id","role");
