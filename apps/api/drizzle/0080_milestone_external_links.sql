CREATE TABLE "milestone_external_link" (
	"id" text PRIMARY KEY NOT NULL,
	"milestone_id" text NOT NULL,
	"integration_id" text NOT NULL,
	"external_id" text NOT NULL,
	"created_at" timestamp DEFAULT (now() AT TIME ZONE 'utc') NOT NULL,
	CONSTRAINT "milestone_external_link_integration_external_unique" UNIQUE("integration_id","external_id"),
	CONSTRAINT "milestone_external_link_milestone_integration_unique" UNIQUE("milestone_id","integration_id")
);
--> statement-breakpoint
ALTER TABLE "milestone_external_link" ADD CONSTRAINT "milestone_external_link_milestone_id_milestone_id_fk" FOREIGN KEY ("milestone_id") REFERENCES "public"."milestone"("id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "milestone_external_link" ADD CONSTRAINT "milestone_external_link_integration_id_integration_id_fk" FOREIGN KEY ("integration_id") REFERENCES "public"."integration"("id") ON DELETE cascade ON UPDATE cascade;