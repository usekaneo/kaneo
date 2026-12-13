ALTER TABLE "task" ADD COLUMN "completed_before_archive" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
-- The old workflow is only known at the transition. Older archives stay unchecked.
CREATE FUNCTION "record_task_archive_completion"() RETURNS trigger LANGUAGE plpgsql AS $$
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
CREATE TRIGGER "task_archive_completion_trigger" BEFORE UPDATE OF "status" ON "task"
FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status
  AND (OLD.status = 'archived' OR NEW.status = 'archived'))
EXECUTE FUNCTION "record_task_archive_completion"();
