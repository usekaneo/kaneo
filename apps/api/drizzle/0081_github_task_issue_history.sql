CREATE TABLE "github_task_issue_history" (
	"task_id" text NOT NULL,
	"workspace_id" text NOT NULL,
	"repository_id" text NOT NULL,
	"issue_number" text NOT NULL,
	"created_from" text,
	CONSTRAINT "github_task_issue_history_task_id_workspace_id_repository_id_issue_number_pk" PRIMARY KEY("task_id","workspace_id","repository_id","issue_number")
);
--> statement-breakpoint
ALTER TABLE "github_task_issue_history" ADD CONSTRAINT "github_task_issue_history_task_id_task_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."task"("id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "github_task_issue_history" ADD CONSTRAINT "github_task_issue_history_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
CREATE INDEX "github_task_issue_history_workspace_idx" ON "github_task_issue_history" USING btree ("workspace_id");