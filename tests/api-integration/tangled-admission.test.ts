import { sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import db from "../../apps/api/src/database";
import {
  loadTangledConnection,
  withTangledConnection,
} from "../../apps/api/src/plugins/tangled/connection";
import { withTangledAdmission } from "../../apps/api/src/plugins/tangled/transaction-admission";
import { resetTestDatabase } from "./helpers/database";
import { createTangledFixture } from "./helpers/tangled";

const originalPoolMax = vi.hoisted(() => {
  const previous = process.env.DATABASE_POOL_MAX;
  process.env.DATABASE_POOL_MAX = "3";
  return previous;
});

afterAll(() => {
  if (originalPoolMax === undefined) delete process.env.DATABASE_POOL_MAX;
  else process.env.DATABASE_POOL_MAX = originalPoolMax;
});

beforeEach(resetTestDatabase);

describe("Tangled transaction admission", () => {
  it("reserves a database connection at capacity and releases slots after errors", async () => {
    const context = await createTangledFixture();
    const connection = await loadTangledConnection(context.integration.id);
    const held = Promise.withResolvers<void>();
    const ready = Promise.withResolvers<void>();
    let started = 0;
    const active = Array.from({ length: 2 }, (_, index) =>
      withTangledConnection(connection, `refs/heads/test-${index}`, () => {
        if (++started === 2) ready.resolve();
        return held.promise;
      }),
    );
    const queued = Array.from({ length: 32 }, () =>
      withTangledAdmission(async () => undefined),
    );
    try {
      await expect(
        withTangledAdmission(async () => undefined),
      ).rejects.toMatchObject({
        status: 503,
      });
      await ready.promise;
      await db.execute(sql`select 1`);
    } finally {
      held.resolve();
      await Promise.all([...active, ...queued]);
    }
    await expect(
      withTangledAdmission(async () => {
        throw new Error("expected failure");
      }),
    ).rejects.toThrow("expected failure");
    await expect(withTangledAdmission(async () => "available")).resolves.toBe(
      "available",
    );
  });

  it("times out queued work without occupying a later slot", async () => {
    const held = Promise.withResolvers<void>();
    const active = Array.from({ length: 2 }, () =>
      withTangledAdmission(() => held.promise),
    );
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      const queued = withTangledAdmission(async () => undefined);
      const rejection = expect(queued).rejects.toMatchObject({ status: 503 });
      await vi.advanceTimersByTimeAsync(2_000);
      await rejection;
    } finally {
      vi.useRealTimers();
      held.resolve();
      await Promise.all(active);
    }
    await expect(withTangledAdmission(async () => "available")).resolves.toBe(
      "available",
    );
  });
});
