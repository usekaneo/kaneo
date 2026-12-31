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

export async function resetTestDatabase() {
  // Let notification handlers finish before taking exclusive locks.
  await drainEventWork();
  await ensureTestDatabaseMigrated();

  // Discover ordinary and partitioned tables on every reset, including tables
  // outside the schema registry. One statement keeps all locks through DELETE
  // and scopes the foreign-key bypass to this reset (requires a superuser).
  await db.execute(sql`
    DO $$
    DECLARE
      targets text[];
    BEGIN
      SELECT array_agg(format('public.%I', relname) ORDER BY relname)
        INTO targets
        FROM pg_catalog.pg_class
        WHERE relnamespace = 'public'::regnamespace AND relkind IN ('r', 'p');

      IF targets IS NULL THEN
        RAISE EXCEPTION 'resetTestDatabase found no public tables. Did migrations run?';
      END IF;

      -- Wait for any earlier write before clearing the few rows left by a test.
      EXECUTE 'LOCK TABLE ' || array_to_string(targets, ', ') || ' IN ACCESS EXCLUSIVE MODE';
      SET LOCAL session_replication_role = replica;
      EXECUTE 'DELETE FROM ' || array_to_string(targets, '; DELETE FROM ');
    END $$;
  `);
}
