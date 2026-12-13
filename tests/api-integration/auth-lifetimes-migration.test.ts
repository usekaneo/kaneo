import { readFileSync } from "node:fs";
import { eq, sql } from "drizzle-orm";
import { beforeEach, expect, it } from "vite-plus/test";
import db, { schema } from "../../apps/api/src/database";
import { resetTestDatabase } from "./helpers/database";
import { createWorkspaceMember } from "./helpers/fixtures";

const migration = readFileSync(
  new URL("../../apps/api/drizzle/0077_auth_lifetimes.sql", import.meta.url),
  "utf8",
);

beforeEach(resetTestDatabase);

it("preserves active API key limits when upgrading and keeps the new anchor on replay", async () => {
  const { user } = await createWorkspaceMember();
  await db.transaction(async (tx) => {
    await tx.execute(
      sql`ALTER TABLE apikey DROP COLUMN rate_limit_window_start`,
    );
    const anchor = new Date("2026-09-10T00:00:00.000Z");
    await tx.execute(sql`
      INSERT INTO apikey (id, key, reference_id, rate_limit_enabled, last_request, request_count, created_at, updated_at)
      VALUES ('active', 'active-hash', ${user.id}, true, ${anchor.toISOString()}, 3, now(), now()),
        ('disabled', 'disabled-hash', ${user.id}, false, ${anchor.toISOString()}, 0, now(), now())
    `);
    await tx.execute(sql.raw(migration));
    const latest = new Date(anchor.getTime() + 10_000);
    await tx
      .update(schema.apikeyTable)
      .set({ lastRequest: latest })
      .where(eq(schema.apikeyTable.id, "active"));
    await tx.execute(sql.raw(migration));
    const keys = await tx
      .select()
      .from(schema.apikeyTable)
      .orderBy(schema.apikeyTable.id);
    expect(keys).toMatchObject([
      {
        id: "active",
        rateLimitWindowStart: anchor,
        lastRequest: latest,
        requestCount: 3,
      },
      { id: "disabled", rateLimitWindowStart: null, lastRequest: anchor },
    ]);
  });
});

it("only grants renewal time to still-live short-lived OAuth registrations", async () => {
  const now = Date.now();
  const day = 86_400_000;
  const expired = new Date(now - day);
  const soon = new Date(now + day);
  const later = new Date(now + 90 * day);
  const state = schema.mcpOauthStateTable;
  await db.insert(state).values([
    { key: "expired", kind: "client", payload: {}, expiresAt: expired },
    { key: "live", kind: "client", payload: {}, expiresAt: soon },
    { key: "long", kind: "client", payload: {}, expiresAt: later },
    { key: "code", kind: "code", payload: {}, expiresAt: soon },
  ]);
  await db.execute(sql.raw(migration));
  const rows = await db.select().from(state);
  const expiries = Object.fromEntries(
    rows.map(({ key, expiresAt }) => [key, expiresAt]),
  );
  expect(expiries).toMatchObject({ expired, long: later, code: soon });
  expect(expiries.live.getTime()).toBeGreaterThan(now + 36 * day);
  expect(expiries.live.getTime()).toBeLessThan(now + 38 * day);
});
