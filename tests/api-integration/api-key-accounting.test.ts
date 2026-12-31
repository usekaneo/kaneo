import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { auth } from "../../apps/api/src/auth";
import db, { getDatabasePool, schema } from "../../apps/api/src/database";
import { verifyApiKey } from "../../apps/api/src/utils/verify-api-key";
import { resetTestDatabase } from "./helpers/database";
import { insertFixture, createWorkspaceMember } from "./helpers/fixtures";

beforeEach(resetTestDatabase);
async function seedKey(
  overrides: Partial<typeof schema.apikeyTable.$inferInsert> = {},
) {
  const { user } = await createWorkspaceMember();
  const key = `review-test-${user.id}`.padEnd(64, "x");
  const row = await insertFixture(schema.apikeyTable, {
    referenceId: user.id,
    userId: user.id,
    key: createHash("sha256").update(key).digest("base64url"),
    createdAt: new Date(),
    updatedAt: new Date(),
    rateLimitEnabled: true,
    rateLimitMax: 2,
    rateLimitTimeWindow: 60000,
    ...overrides,
  });
  return { key, row };
}

describe("API key accounting", () => {
  it("enforces a rate window across concurrent requests", async () => {
    const { key, row } = await seedKey();
    const results = await Promise.all(
      Array.from({ length: 6 }, () => verifyApiKey(key)),
    );
    expect(results.filter((r) => r?.status === "valid")).toHaveLength(2);
    expect(results.filter((r) => r?.status === "rate_limited")).toHaveLength(4);
    const [saved] = await db
      .select()
      .from(schema.apikeyTable)
      .where(eq(schema.apikeyTable.id, row.id));
    expect(saved).toMatchObject({ requestCount: 2 });
  });
  it("atomically consumes the last remaining request", async () => {
    const { key } = await seedKey({ remaining: 1, rateLimitEnabled: false });
    const results = await Promise.all(
      Array.from({ length: 5 }, () => verifyApiKey(key)),
    );
    expect(results.filter((r) => r?.status === "valid")).toHaveLength(1);
    expect(results.filter((r) => r?.status === "usage_exceeded")).toHaveLength(
      4,
    );
  });
  it("refills eligible quota and resets an expired window", async () => {
    const old = new Date(Date.now() - 120000);
    const { key } = await seedKey({
      remaining: 0,
      refillAmount: 3,
      refillInterval: 60000,
      lastRefillAt: old,
      lastRequest: old,
      requestCount: 2,
    });
    expect(await verifyApiKey(key)).toMatchObject({ status: "valid" });
  });
});

it("creates normal API keys with the configured 100-per-minute limit", async () => {
  const { user } = await createWorkspaceMember();
  const created = await auth.api.createApiKey({
    body: { userId: user.id, name: "default limits" },
  });
  const [saved] = await db
    .select()
    .from(schema.apikeyTable)
    .where(eq(schema.apikeyTable.id, created.id));
  expect(saved).toMatchObject({
    rateLimitMax: 100,
    rateLimitTimeWindow: 60_000,
  });
  expect(await verifyApiKey(created.key)).toMatchObject({
    status: "valid",
    rateLimit: { limit: 100, remaining: 99 },
  });
});

async function holdRowLock(id: string) {
  const locked = Promise.withResolvers<void>();
  const hold = Promise.withResolvers<void>();
  const holder = db.transaction(async (tx) => {
    await tx
      .select()
      .from(schema.apikeyTable)
      .where(eq(schema.apikeyTable.id, id))
      .for("update");
    locked.resolve();
    await hold.promise;
  });
  await locked.promise;
  return { release: hold.resolve, holder };
}

it("reads a key without waiting for its row lock", async () => {
  const { key, row } = await seedKey({ remaining: 1 });
  const { release, holder } = await holdRowLock(row.id);
  try {
    const result = await Promise.race([
      verifyApiKey(key, { consume: false }),
      new Promise((resolve) => setTimeout(() => resolve("blocked"), 2_000)),
    ]);
    expect(result).toMatchObject({
      status: "valid",
      rateLimit: { limit: 2, remaining: 2 },
    });
  } finally {
    release();
    await holder;
  }
});

it("rejects a key that expires while waiting for its row lock", async () => {
  const now = Date.now();
  const expiresAt = new Date(now + 60_000);
  const { key, row } = await seedKey({ expiresAt, remaining: 1 });
  const { release, holder } = await holdRowLock(row.id);
  try {
    // Keep PostgreSQL and polling on real time while controlling key expiry.
    vi.useFakeTimers({ toFake: ["Date"], now });
    const verification = verifyApiKey(key);
    let waiting = false;
    for (let attempt = 0; attempt < 100 && !waiting; attempt++) {
      const result = await getDatabasePool().query<{ waiting: boolean }>(
        `SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock' AND query LIKE '%"apikey"%') AS waiting`,
      );
      waiting = result.rows.some((row) => row.waiting);
      if (!waiting) await new Promise((resolve) => setTimeout(resolve, 10));
    }
    expect(waiting).toBe(true);
    vi.setSystemTime(expiresAt);
    release();
    await expect(verification).resolves.toBeNull();
    const [saved] = await db
      .select()
      .from(schema.apikeyTable)
      .where(eq(schema.apikeyTable.id, row.id));
    expect(saved).toMatchObject({ remaining: 1, requestCount: 0 });
  } finally {
    vi.useRealTimers();
    release();
    await holder;
  }
});
