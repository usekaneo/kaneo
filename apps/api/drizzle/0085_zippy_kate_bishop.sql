CREATE TABLE "instance_github_app" (
	"id" text PRIMARY KEY DEFAULT 'instance' NOT NULL,
	"app_id" text NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"owner" text NOT NULL,
	"owned_by_organization" boolean NOT NULL,
	"client_id" text NOT NULL,
	"client_secret_encrypted" text NOT NULL,
	"webhook_secret_encrypted" text NOT NULL,
	"private_key_encrypted" text NOT NULL,
	"sign_in_enabled" boolean DEFAULT false NOT NULL,
	"linked_account_ids" text[] DEFAULT '{}' NOT NULL,
	"created_at" timestamp DEFAULT (now() AT TIME ZONE 'utc') NOT NULL
);
