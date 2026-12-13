ALTER TABLE "apikey" ADD COLUMN IF NOT EXISTS "rate_limit_window_start" timestamp;
--> statement-breakpoint
UPDATE "apikey" SET "rate_limit_window_start" = "last_request"
WHERE "rate_limit_window_start" IS NULL AND "rate_limit_enabled" AND "last_request" IS NOT NULL;
--> statement-breakpoint
-- Legacy registrations have no link to an issued token. Give live clients a
-- renewal period beyond any existing 30-day token without reviving expired IDs.
UPDATE "mcp_oauth_state" SET "expires_at" = (now() AT TIME ZONE 'UTC') + interval '37 days'
WHERE "kind" = 'client'
  AND "expires_at" > (now() AT TIME ZONE 'UTC')
  AND "expires_at" < (now() AT TIME ZONE 'UTC') + interval '37 days';
