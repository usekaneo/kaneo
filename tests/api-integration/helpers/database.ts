import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { sql } from "drizzle-orm";
import type { PgRelationalQuery } from "drizzle-orm/pg-core/query-builders/query";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Client } from "pg";
import db from "../../../apps/api/src/database";
import { drainEventWork } from "../../../apps/api/src/events/pending";

// Keep the read lazy so concurrent writes run exactly when the caller executes it.
export function interceptQuery<T>(
  query: PgRelationalQuery<T>,
  run: (execute: () => Promise<T>) => Promise<T>,
) {
  const execute = query.execute.bind(query);
  query.execute = () => run(execute);
  return query;
}

const currentDir = dirname(fileURLToPath(import.meta.url));
const migrationsFolder = resolve(currentDir, "../../../apps/api/drizzle");

let migrationPromise: Promise<void> | null = null;

function getDatabaseName(connectionString: string) {
  return new URL(connectionString).pathname.replace(/^\//, "");
}

function getAdminDatabaseUrl(connectionString: string) {
  const url = new URL(connectionString);
  url.pathname = "/postgres";
  return url.toString();
}

function quoteIdentifier(identifier: string) {
  return `"${identifier.replaceAll('"', '""')}"`;
}

async function ensureTestDatabaseExists() {
  const connectionString = process.env.DATABASE_URL;

  if (!connectionString) {
    throw new Error("DATABASE_URL must be defined for integration tests");
  }

  const databaseName = getDatabaseName(connectionString);

  if (!databaseName.endsWith("_test")) {
    throw new Error(
      `Refusing to manage non-test database "${databaseName}". DATABASE_URL must point to a test database.`,
    );
  }

  const adminClient = new Client({
    connectionString: getAdminDatabaseUrl(connectionString),
  });

  await adminClient.connect();

  try {
    const result = await adminClient.query(
      "SELECT 1 FROM pg_database WHERE datname = $1",
      [databaseName],
    );

    if (result.rowCount === 0) {
      await adminClient.query(
        `CREATE DATABASE ${quoteIdentifier(databaseName)}`,
      );
    }
  } finally {
    await adminClient.end();
  }
}

export async function ensureTestDatabaseMigrated() {
  if (!migrationPromise) {
    migrationPromise = (async () => {
      await ensureTestDatabaseExists();
      await migrate(db, {
        migrationsFolder,
      });
    })();
  }

  try {
    await migrationPromise;
  } catch (error) {
    migrationPromise = null;
    throw error;
  }
}

// Ponytail: query Postgres directly. The catalog is the canonical source of
// what tables actually exist after migrations run. Reflecting on the schema
// object in apps/api/src/database misses any table that is not exported from
// the index.ts registry (for example mcp_oauth_state and task_reminder_sent).
async function listPublicTableNames(): Promise<string[]> {
  const result = await db.execute<{ table_name: string }>(sql`
    SELECT table_name
    FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_type = 'BASE TABLE'
    ORDER BY table_name
  `);

  return result.rows.map((row) => row.table_name);
}

export async function resetTestDatabase() {
  // Notification handlers can still be reading several tables after a request
  // returns. Let them finish before TRUNCATE takes exclusive locks.
  await drainEventWork();
  await ensureTestDatabaseMigrated();

  const tableNames = await listPublicTableNames();

  if (tableNames.length === 0) {
    throw new Error(
      "resetTestDatabase found no tables to truncate. Did migrations run?",
    );
  }

  const quotedTableNames = tableNames.map(quoteIdentifier);

  // TRUNCATE rewrites every table's files, about 70 ms per test, while deleting
  // the few rows a test leaves takes about 1 ms. Lock first, as TRUNCATE does, so
  // a write still in flight from the previous test cannot survive the reset. The
  // replica role skips foreign keys, so order does not matter (needs superuser).
  await db.transaction(async (tx) => {
    await tx.execute(
      sql.raw(
        `LOCK TABLE ${quotedTableNames.join(", ")} IN ACCESS EXCLUSIVE MODE`,
      ),
    );
    await tx.execute(
      sql.raw(
        [
          "SET LOCAL session_replication_role = replica",
          ...quotedTableNames.map((name) => `DELETE FROM ${name}`),
        ].join("; "),
      ),
    );
  });
}
