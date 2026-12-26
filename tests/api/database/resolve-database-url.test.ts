import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  beforeAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";
import {
  resolveDatabaseConfig,
  resolveDatabaseConnectionString,
} from "../../../apps/api/src/database/resolve-database-url";

const keys = [
  "DATABASE_URL",
  "DATABASE_POOL_MAX",
  "POSTGRES_HOST",
  "POSTGRES_PORT",
  "POSTGRES_DB",
  "POSTGRES_USER",
  "POSTGRES_PASSWORD",
  "POSTGRES_PASSWORD_FILE",
] as const;

describe("resolve-database-url", () => {
  let directory: string;
  beforeAll(() => {
    directory = mkdtempSync(path.join(tmpdir(), "kaneo-db-secret-"));
    return () => rmSync(directory, { recursive: true, force: true });
  });

  beforeEach(() => {
    for (const key of keys) vi.stubEnv(key, undefined);
  });

  afterEach(() => vi.unstubAllEnvs());

  it("uses the explicit URL and pool size in the resolved config", () => {
    process.env.DATABASE_URL = "postgresql://app:secret@example.com:5433/appdb";
    process.env.DATABASE_POOL_MAX = " 2 ";

    expect(resolveDatabaseConfig()).toMatchObject({
      connectionString: "postgresql://app:secret@example.com:5433/appdb",
      source: "DATABASE_URL",
      host: "example.com",
      port: 5433,
      database: "appdb",
      username: "app",
      poolMax: 2,
      logConfig: { poolMax: 2 },
    });
  });

  it("derives DATABASE_URL from POSTGRES_* when a derivation signal is present", () => {
    process.env.POSTGRES_PASSWORD = "password";
    process.env.POSTGRES_HOST = "db.internal";
    process.env.POSTGRES_PORT = "6543";
    process.env.POSTGRES_DB = "kaneo_dev";
    process.env.POSTGRES_USER = "kaneo";

    expect(resolveDatabaseConfig()).toMatchObject({
      connectionString:
        "postgresql://kaneo:password@db.internal:6543/kaneo_dev",
      source: "POSTGRES_ENV",
      host: "db.internal",
      port: 6543,
      database: "kaneo_dev",
      username: "kaneo",
    });
  });

  it("uses bundled-image defaults when deriving from POSTGRES_PASSWORD alone", () => {
    process.env.POSTGRES_PASSWORD = "super-secret";

    const config = resolveDatabaseConfig();
    expect(config.logConfig).not.toHaveProperty("password");
    expect(JSON.stringify(config.logConfig)).not.toContain("super-secret");
    expect(config).toMatchObject({
      connectionString: "postgresql://kaneo:super-secret@postgres:5432/kaneo",
      source: "POSTGRES_ENV",
      host: "postgres",
      port: 5432,
      database: "kaneo",
      username: "kaneo",
    });
  });

  it("derives and URL-encodes POSTGRES_PASSWORD_FILE when no direct password exists", () => {
    const file = path.join(directory, "db-password");
    writeFileSync(file, "space &/#%!'\n");
    process.env.POSTGRES_PASSWORD_FILE = file;

    expect(resolveDatabaseConfig()).toMatchObject({
      connectionString:
        "postgresql://kaneo:space%20%26%2F%23%25!'@postgres:5432/kaneo",
      source: "POSTGRES_ENV",
    });
  });

  it("keeps direct database credentials ahead of file credentials", () => {
    process.env.POSTGRES_PASSWORD = "direct";
    process.env.POSTGRES_PASSWORD_FILE = path.join(directory, "missing");
    expect(resolveDatabaseConnectionString()).toBe(
      "postgresql://kaneo:direct@postgres:5432/kaneo",
    );

    process.env.DATABASE_URL = "postgresql://app:db@example.com/app";
    process.env.POSTGRES_PASSWORD = "";
    expect(resolveDatabaseConnectionString()).toBe(process.env.DATABASE_URL);
  });

  it("fails when POSTGRES_PASSWORD_FILE is missing or empty", () => {
    const file = path.join(directory, "empty-password");
    process.env.POSTGRES_PASSWORD_FILE = file;
    expect(() => resolveDatabaseConfig()).toThrow(
      "POSTGRES_PASSWORD_FILE could not be read",
    );

    writeFileSync(file, "\n");
    expect(() => resolveDatabaseConfig()).toThrow(
      "POSTGRES_PASSWORD_FILE points to an empty file",
    );
  });

  it("preserves the localhost fallback when only POSTGRES_DB and POSTGRES_USER are set", () => {
    process.env.POSTGRES_DB = "kaneo";
    process.env.POSTGRES_USER = "kaneo";

    expect(resolveDatabaseConfig()).toMatchObject({
      connectionString: "postgresql://localhost:5432/kaneo",
      source: "LOCAL_FALLBACK",
      host: "localhost",
      port: 5432,
      database: "kaneo",
      username: "",
    });
  });

  it("throws when derivation is attempted without POSTGRES_PASSWORD", () => {
    process.env.POSTGRES_HOST = "db.internal";

    expect(() => resolveDatabaseConfig()).toThrow(
      "POSTGRES_PASSWORD must be set when deriving DATABASE_URL from POSTGRES_* variables",
    );
  });
});
