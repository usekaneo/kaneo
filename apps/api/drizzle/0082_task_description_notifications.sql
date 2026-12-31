CREATE TABLE "task_description_notification" (
	"id" text PRIMARY KEY NOT NULL,
	"task_id" text NOT NULL,
	"integration_id" text NOT NULL,
	"user_id" text,
	"old_description" text,
	"baseline_hash" text NOT NULL,
	"description_hash" text NOT NULL,
	"destination_hash" text NOT NULL,
	"due_at" timestamp NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "task_description_notification_target" UNIQUE("task_id","integration_id")
);
--> statement-breakpoint
ALTER TABLE "task_description_notification" ADD CONSTRAINT "task_description_notification_task_id_task_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."task"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_description_notification" ADD CONSTRAINT "task_description_notification_integration_id_integration_id_fk" FOREIGN KEY ("integration_id") REFERENCES "public"."integration"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_description_notification" ADD CONSTRAINT "task_description_notification_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "task_description_notification_due_idx" ON "task_description_notification" USING btree ("due_at");