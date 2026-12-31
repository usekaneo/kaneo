import { execFile } from "node:child_process";
import { resolve } from "node:path";
import { promisify } from "node:util";
import { expect, it } from "vite-plus/test";
import { ensureTestDatabaseMigrated } from "./helpers/database";

it("rejects an interrupted query and keeps the pool usable", async () => {
  await ensureTestDatabaseMigrated();

  // Run outside Vitest so its uncaught-exception handler cannot mask an exit.
  const { stdout } = await promisify(execFile)(
    process.execPath,
    [
      "--import",
      "tsx",
      "--input-type=module",
      "-e",
      `
        import assert from "node:assert/strict";
        import { setTimeout } from "node:timers/promises";
        import { getDatabasePool } from "./src/database/index.ts";

        const pool = getDatabasePool();
        try {
          const client = await pool.connect();
          let queryError;
          try {
            const { rows: [{ pid }] } = await client.query("select pg_backend_pid() as pid");
            // events.once would also register an error listener on the client.
            const disconnected = new Promise((done) => client.once("end", done));
            const interrupted = client.query("select pg_sleep(30)").catch((error) => error);
            const deadline = Date.now() + 5000;
            for (;;) {
              const { rowCount } = await pool.query(
                "select 1 from pg_stat_activity where pid = $1 and wait_event = 'PgSleep'",
                [pid],
              );
              if (rowCount === 1) break;
              assert.ok(Date.now() < deadline, "query did not start");
              await setTimeout(20);
            }

            const { rows: [{ terminated }] } = await pool.query(
              "select pg_terminate_backend($1) as terminated",
              [pid],
            );
            assert.equal(terminated, true);
            queryError = (await interrupted).code;
            await disconnected;
          } finally {
            client.release(true);
          }

          const { rows: [{ value }] } = await pool.query("select 1 as value");
          console.log(JSON.stringify({ queryError, value }));
        } finally {
          await pool.end();
        }
      `,
    ],
    {
      cwd: resolve(import.meta.dirname, "../../apps/api"),
      env: {
        PATH: process.env.PATH,
        NODE_ENV: "test",
        DATABASE_URL: process.env.DATABASE_URL,
        DATABASE_POOL_MAX: "2",
      },
      timeout: 20_000,
    },
  );

  expect(JSON.parse(stdout)).toEqual({ queryError: "57P01", value: 1 });
});
