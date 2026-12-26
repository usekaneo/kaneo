import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";
import { prepareDatabaseStartup } from "../../../apps/api/src/database/prepare-database-startup";

const safeDetails = {
  source: "DATABASE_URL",
  host: "postgres",
  port: 5432,
  database: "kaneo",
  username: "kaneo",
  poolMax: 10,
};

describe("prepare-database-startup", () => {
  beforeEach(() => {
    vi.stubEnv(
      "DATABASE_URL",
      "postgresql://kaneo:password@postgres:5432/kaneo",
    );
    vi.stubEnv("DATABASE_POOL_MAX", "10");
  });

  afterEach(() => vi.unstubAllEnvs());

  it("waits for database readiness before running startup migrations", async () => {
    const events: string[] = [];

    await prepareDatabaseStartup({
      waitForDatabase: async () => {
        events.push("wait");
      },
      runStartupMigrations: async () => {
        events.push("migrate");
      },
      logInfo: () => {
        events.push("log");
      },
    });

    expect(events).toEqual(["log", "wait", "migrate"]);
  });

  it("logs safe connection details and skips migrations if readiness fails", async () => {
    const waitError = new Error("getaddrinfo EAI_AGAIN postgres");
    const runStartupMigrations = vi.fn();
    const logError = vi.fn();

    await expect(
      prepareDatabaseStartup({
        waitForDatabase: async () => {
          throw waitError;
        },
        runStartupMigrations,
        logInfo: vi.fn(),
        logError,
      }),
    ).rejects.toThrow(/startup failed for postgres:5432\/kaneo/);

    expect(runStartupMigrations).not.toHaveBeenCalled();
    expect(logError).toHaveBeenCalledWith(
      expect.stringMatching(/readiness/i),
      safeDetails,
      waitError,
    );
  });

  it("logs migration failures separately from readiness failures", async () => {
    const migrationError = new Error("permission denied for schema public");
    const logError = vi.fn();

    await expect(
      prepareDatabaseStartup({
        waitForDatabase: async () => undefined,
        runStartupMigrations: async () => {
          throw migrationError;
        },
        logInfo: vi.fn(),
        logError,
      }),
    ).rejects.toThrow(/migrations failed for postgres:5432\/kaneo/);

    expect(logError).toHaveBeenCalledWith(
      expect.stringMatching(/migrations/i),
      safeDetails,
      migrationError,
    );
  });

  it("rejects an invalid DATABASE_POOL_MAX before waiting for the database", async () => {
    vi.stubEnv("DATABASE_POOL_MAX", "not-a-number");
    const waitForDatabase = vi.fn();

    await expect(
      prepareDatabaseStartup({
        waitForDatabase,
        runStartupMigrations: vi.fn(),
        logError: vi.fn(),
      }),
    ).rejects.toThrow(/configuration failed/);
    expect(waitForDatabase).not.toHaveBeenCalled();
  });
});
