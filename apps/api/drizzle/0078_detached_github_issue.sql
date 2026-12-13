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
