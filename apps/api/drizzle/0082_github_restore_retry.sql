CREATE TABLE "github_restore_retry" (
	"task_id" text NOT NULL,
	"integration_id" text NOT NULL,
	"project_id" text NOT NULL,
	"repository_id" text NOT NULL,
	"due_at" timestamp NOT NULL,
	"attempt" integer NOT NULL,
	"revision" text NOT NULL,
	CONSTRAINT "github_restore_retry_task_id_integration_id_pk" PRIMARY KEY("task_id","integration_id")
);
--> statement-breakpoint
ALTER TABLE "github_restore_retry" ADD CONSTRAINT "github_restore_retry_task_id_task_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."task"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "github_restore_retry" ADD CONSTRAINT "github_restore_retry_integration_id_integration_id_fk" FOREIGN KEY ("integration_id") REFERENCES "public"."integration"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "github_restore_retry" ADD CONSTRAINT "github_restore_retry_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "github_restore_retry_due_idx" ON "github_restore_retry" USING btree ("due_at");--> statement-breakpoint
CREATE INDEX "github_restore_retry_integration_idx" ON "github_restore_retry" USING btree ("integration_id");--> statement-breakpoint
CREATE INDEX "github_restore_retry_project_idx" ON "github_restore_retry" USING btree ("project_id");