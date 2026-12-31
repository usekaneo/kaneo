import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vite-plus/test";
import db from "../../apps/api/src/database";
import {
  renewJobLease,
  withJobLease,
} from "../../apps/api/src/scheduler/leader-lock";
import { ensureTestDatabaseMigrated } from "./helpers/database";

const LEASE = "integration-test-lease";

async function clearLease() {
  await db.execute(sql`DELETE FROM job_lease WHERE "name" = ${LEASE};`);
}

async function readLease() {
  const rows = await db.execute(
    sql`SELECT "owner", "expires_at" FROM job_lease WHERE "name" = ${LEASE};`,
  );
  return rows.rows[0];
}

beforeAll(async () => {
  await ensureTestDatabaseMigrated();
});

describe("withJobLease", () => {
  it("blocks only the held lease name", async () => {
    await clearLease();
    const competing = vi.fn(async () => "ran");
    const skip = () => "skipped";

    const first = await withJobLease(
      LEASE,
      async () => {
        await expect(withJobLease(LEASE, competing, skip)).resolves.toBe(
          "skipped",
        );
        expect(competing).not.toHaveBeenCalled();
        await expect(
          withJobLease(`${LEASE}-other`, competing, skip),
        ).resolves.toBe("ran");
        expect(competing).toHaveBeenCalledOnce();
        return "ran";
      },
      skip,
    );

    expect(first).toBe("ran");
    expect(await readLease()).toBeUndefined();
    await expect(withJobLease(LEASE, competing, skip)).resolves.toBe("ran");
  });

  it("releases the lease when the job throws", async () => {
    await clearLease();

    await expect(
      withJobLease(
        LEASE,
        async () => {
          throw new Error("job blew up");
        },
        () => "skipped",
      ),
    ).rejects.toThrow("job blew up");

    expect(await readLease()).toBeUndefined();

    const after = await withJobLease(
      LEASE,
      async () => "ran",
      () => "skipped",
    );
    expect(after).toBe("ran");
  });

  it("takes over a lease left behind by a crashed replica", async () => {
    await clearLease();

    await db.execute(sql`
      INSERT INTO job_lease ("name", "owner", "expires_at")
      VALUES (${LEASE}, 'dead-replica', timezone('UTC', now()) - interval '1 minute');
    `);

    const result = await withJobLease(
      LEASE,
      async () => "ran",
      () => "skipped",
    );

    expect(result).toBe("ran");
  });

  it("does not take over a lease that is still live", async () => {
    await clearLease();

    await db.execute(sql`
      INSERT INTO job_lease ("name", "owner", "expires_at")
      VALUES (${LEASE}, 'other-replica', timezone('UTC', now()) + interval '10 minutes');
    `);

    const result = await withJobLease(
      LEASE,
      async () => "ran",
      () => "skipped",
    );

    expect(result).toBe("skipped");
    expect((await readLease())?.owner).toBe("other-replica");

    await clearLease();
  });
});

describe("scheduled job occurrences", () => {
  const scheduledAt = new Date("2026-01-02T00:00:00Z");
  const nextScheduledAt = new Date("2026-01-02T01:00:00Z");

  it("skips delayed duplicates and accepts a newer occurrence after the job returns", async () => {
    await clearLease();
    const run = vi.fn(async () => "ran");
    const skip = () => "skipped";

    await expect(withJobLease(LEASE, run, skip, { scheduledAt })).resolves.toBe(
      "ran",
    );
    await expect(withJobLease(LEASE, run, skip, { scheduledAt })).resolves.toBe(
      "skipped",
    );
    await expect(
      withJobLease(LEASE, run, skip, { scheduledAt: nextScheduledAt }),
    ).resolves.toBe("ran");
    await expect(withJobLease(LEASE, run, skip, { scheduledAt })).resolves.toBe(
      "skipped",
    );
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("blocks newer occurrences while an earlier occurrence still holds the lease", async () => {
    await clearLease();
    const held = Promise.withResolvers<void>();
    const run = vi.fn(async () => {
      await held.promise;
      return "ran";
    });
    const skip = () => "skipped";
    const running = withJobLease(LEASE, run, skip, { scheduledAt });

    try {
      await vi.waitFor(() => expect(run).toHaveBeenCalledTimes(1));
      await expect(
        withJobLease(LEASE, run, skip, { scheduledAt: nextScheduledAt }),
      ).resolves.toBe("skipped");
    } finally {
      held.resolve();
      await expect(running).resolves.toBe("ran");
    }
  });

  it("keeps an attempted occurrence after failure and guards a newer lease from stale renewal", async () => {
    await clearLease();
    await expect(
      withJobLease(
        LEASE,
        async () => {
          throw new Error("job failed");
        },
        () => null,
        { scheduledAt },
      ),
    ).rejects.toThrow("job failed");

    const run = vi.fn(async () => "ran");
    await expect(
      withJobLease(LEASE, run, () => null, { scheduledAt }),
    ).resolves.toBeNull();
    expect(run).not.toHaveBeenCalled();
    await withJobLease(
      LEASE,
      async () => {
        await expect(renewJobLease(LEASE, scheduledAt, 60_000)).resolves.toBe(
          false,
        );
        await expect(
          renewJobLease(LEASE, nextScheduledAt, 60_000),
        ).resolves.toBe(true);
      },
      () => {
        throw new Error("new occurrence was skipped");
      },
      { scheduledAt: nextScheduledAt },
    );
  });
});

describe("job lease timestamps outside UTC", () => {
  afterAll(() => vi.unstubAllEnvs());

  it("stores and renews expiry using the database clock", async () => {
    vi.stubEnv("TZ", "America/New_York");
    expect(new Intl.DateTimeFormat().resolvedOptions().timeZone).toBe(
      "America/New_York",
    );
    await clearLease();
    const scheduledAt = new Date("2026-01-02T00:00:00Z");
    const secondsLeft = async () => {
      const rows = await db.execute(sql`
        SELECT extract(epoch FROM "expires_at" - timezone('UTC', now())) AS "seconds"
        FROM job_lease WHERE "name" = ${LEASE};
      `);
      return Number(rows.rows[0]?.seconds);
    };

    await withJobLease(
      LEASE,
      async () => {
        const initial = await secondsLeft();
        expect(initial).toBeGreaterThan(50);
        expect(initial).toBeLessThanOrEqual(60);
        await expect(renewJobLease(LEASE, scheduledAt, 120_000)).resolves.toBe(
          true,
        );
        const renewed = await secondsLeft();
        expect(renewed).toBeGreaterThan(110);
        expect(renewed).toBeLessThanOrEqual(120);
      },
      () => {
        throw new Error("could not claim lease");
      },
      { scheduledAt, leaseMs: 60_000 },
    );
  });
});
