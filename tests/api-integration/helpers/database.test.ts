import { randomUUID } from "node:crypto";
import { setImmediate } from "node:timers/promises";
import { sql } from "drizzle-orm";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";
import db, { getDatabasePool } from "../../../apps/api/src/database";
import {
  jobLeaseTable,
  mcpOauthStateTable,
  taskReminderSentTable,
} from "../../../apps/api/src/database/schema";
import { trackEventWork } from "../../../apps/api/src/events/pending";
import { resetTestDatabase } from "./database";
import { createProjectFixture, createWorkspaceMember } from "./fixtures";
import { createTaskFixture } from "./project-access/create-task-fixture";

async function seedMcpOauthStateRow(): Promise<string> {
  const id = `mcp-oauth-${randomUUID()}`;
  await db.insert(mcpOauthStateTable).values({
    id,
    kind: "test",
    key: `key-${randomUUID()}`,
    payload: {},
    expiresAt: new Date(Date.now() + 60_000),
  });
  return id;
}

async function rowExists(tableName: string, id: string): Promise<boolean> {
  const result = await db.execute<{ exists: boolean }>(sql`
    SELECT EXISTS (
      SELECT 1 FROM ${sql.raw(`"${tableName}"`)}
      WHERE id = ${id}
    ) AS exists
  `);
  return result.rows[0]?.exists === true;
}

describe("resetTestDatabase", () => {
  beforeEach(async () => {
    await resetTestDatabase();
  });

  afterEach(async () => {
    await resetTestDatabase();
  });

  it("finishes a pending event write before resetting the database", async () => {
    const release = Promise.withResolvers<void>();
    const write = trackEventWork(release.promise.then(seedMcpOauthStateRow));
    const query = vi.spyOn(getDatabasePool(), "query");
    const reset = resetTestDatabase();
    await setImmediate();
    const queriesBeforeRelease = query.mock.calls.length;
    query.mockRestore();
    release.resolve();
    const [id] = await Promise.all([write, reset]);

    expect(queriesBeforeRelease).toBe(0);
    expect(await rowExists("mcp_oauth_state", id)).toBe(false);
  });

  it("clears a write that commits while the reset waits for locks", async () => {
    let reset: Promise<void> | undefined;
    try {
      await db.transaction(async (tx) => {
        await tx.insert(jobLeaseTable).values({
          name: "reset-probe",
          owner: "writer",
          expiresAt: new Date(),
        });
        reset = resetTestDatabase();
        await vi.waitFor(
          async () => {
            const locks = await tx.execute(sql`
              SELECT 1 FROM pg_locks
              WHERE relation = 'job_lease'::regclass AND NOT granted
                AND mode = 'AccessExclusiveLock'
                AND pg_backend_pid() = ANY(pg_blocking_pids(pid))
            `);
            expect(locks.rowCount).toBe(1);
          },
          { timeout: 3000 },
        );
      });
    } finally {
      await reset;
    }
    expect(await db.query.jobLeaseTable.findMany()).toEqual([]);
  });

  it("clears reminders linked to a task", async () => {
    const { user, workspace } = await createWorkspaceMember({ role: "admin" });
    const project = await createProjectFixture({ workspaceId: workspace.id });
    const task = await createTaskFixture(project, "Reminder task", user.id);
    const id = `task-reminder-${randomUUID()}`;
    await db.insert(taskReminderSentTable).values({
      id,
      taskId: task.id,
      reminderType: "due-soon",
    });

    await resetTestDatabase();

    expect(await rowExists("task_reminder_sent", id)).toBe(false);
  });

  it("clears tables that live outside the schema registry", async () => {
    // A raw SQL table that no module in apps/api/src/database knows about.
    // If resetTestDatabase ever reverts to deriving its list from the schema
    // registry, this table will not appear in the reset list and the row
    // below will survive the reset.
    // The semicolon belongs to the identifier, even inside the DELETE list.
    const tableName = `unregistered; ${randomUUID()}`;
    const id = `row-${randomUUID()}`;
    const quoted = `"${tableName}"`;

    await db.execute(
      sql.raw(
        `CREATE TABLE ${quoted} (id text PRIMARY KEY, label text NOT NULL)`,
      ),
    );

    try {
      await db.execute(
        sql.raw(`INSERT INTO ${quoted} (id, label) VALUES ('${id}', 'seed')`),
      );

      await resetTestDatabase();

      expect(await rowExists(tableName, id)).toBe(false);
    } finally {
      await db.execute(sql.raw(`DROP TABLE ${quoted}`));
    }
  });
});
