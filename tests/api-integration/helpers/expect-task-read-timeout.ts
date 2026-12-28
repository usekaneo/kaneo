import { sql } from "drizzle-orm";
import { expect, vi } from "vite-plus/test";
import { getDatabasePool } from "../../../apps/api/src/database";
import * as taskReads from "../../../apps/api/src/task/bounded-read";

export async function expectTaskReadTimeout(
  read: () => Promise<unknown>,
  message: string,
) {
  const lock = await getDatabasePool().connect();
  const bounded = taskReads.boundedTaskRead;
  const spy = vi.spyOn(taskReads, "boundedTaskRead");
  try {
    await lock.query("BEGIN");
    await lock.query('LOCK TABLE "task" IN ACCESS EXCLUSIVE MODE');

    // Check the production timeout on the real transaction before shortening
    // just this wait. PostgreSQL still cancels the blocked query itself.
    spy.mockImplementationOnce((query, errorMessage) =>
      bounded(async (tx) => {
        const { rows } = await tx.execute(sql`SHOW statement_timeout`);
        expect(rows[0]?.statement_timeout).toBe("3s");
        await tx.execute(sql`SET LOCAL statement_timeout = '100ms'`);
        return query(tx);
      }, errorMessage),
    );
    await expect(read()).rejects.toMatchObject({ status: 503, message });
    expect(spy).toHaveBeenCalledOnce();
  } finally {
    spy.mockRestore();
    await lock.query("ROLLBACK");
    lock.release();
  }
}
