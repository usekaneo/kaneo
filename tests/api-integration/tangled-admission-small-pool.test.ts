import { sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import db, { getDatabasePool } from "../../apps/api/src/database";
import {
  loadTangledConnection,
  withTangledConnection,
} from "../../apps/api/src/plugins/tangled/connection";
import { resetTestDatabase } from "./helpers/database";
import { createTangledFixture } from "./helpers/tangled";

const originalPoolMax = vi.hoisted(() => {
  const previous = process.env.DATABASE_POOL_MAX;
  process.env.DATABASE_POOL_MAX = "2";
  return previous;
});

afterAll(() => {
  if (originalPoolMax === undefined) delete process.env.DATABASE_POOL_MAX;
  else process.env.DATABASE_POOL_MAX = originalPoolMax;
});

beforeEach(resetTestDatabase);

describe("Tangled admission with a two-connection pool", () => {
  it("keeps one connection available during concurrent slow operations", async () => {
    const context = await createTangledFixture();
    const connection = await loadTangledConnection(context.integration.id);
    const held = Promise.withResolvers<void>();
    const started = Promise.withResolvers<void>();
    const requests = Array.from({ length: 3 }, (_, index) =>
      withTangledConnection(
        connection,
        `refs/heads/test-${index}`,
        async () => {
          started.resolve();
          await held.promise;
        },
      ),
    );
    try {
      await started.promise;
      const pool = getDatabasePool();
      expect(pool.options.max).toBe(2);
      expect(pool.totalCount - pool.idleCount).toBe(1);
      await db.execute(sql`select 1`);
    } finally {
      held.resolve();
      await Promise.all(requests);
    }
  });
});
