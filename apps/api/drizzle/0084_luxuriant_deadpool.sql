CREATE TABLE "instance_email" (
	"id" text PRIMARY KEY DEFAULT 'instance' NOT NULL,
	"host" text NOT NULL,
	"port" integer NOT NULL,
	"secure" boolean NOT NULL,
	"username" text,
	"password_encrypted" text,
	"from_address" text NOT NULL,
	"revision" text NOT NULL,
	"tested_at" timestamp,
	"code_sign_in_enabled" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp DEFAULT (now() AT TIME ZONE 'utc') NOT NULL
);
