import { resolve } from "node:path";
import { defaultExclude, defineConfig } from "vite-plus";
import { BalancedSequencer } from "../../tests/api-integration/sharding/balanced-sequencer";

// The lease test changes the process time zone. Threads inherit their host clock.
const timeZoneTests = ["../../tests/api-integration/leader-lock.test.ts"];

export default defineConfig({
  test: {
    environment: "node",
    projects: [
      {
        test: {
          name: "integration",
          // Hosted shards have exited mid-run without a Vitest report in threads.
          pool: process.env.CI ? "forks" : "threads",
          include: ["../../tests/api-integration/**/*.test.ts"],
          exclude: [...defaultExclude, ...timeZoneTests],
        },
      },
      {
        test: {
          name: "integration-timezone",
          pool: "forks",
          include: timeZoneTests,
        },
      },
    ],
    setupFiles: ["../../tests/api-integration/setup.ts"],
    // setup.ts gives each worker its own database.
    maxWorkers: 4,
    sequence: { sequencer: BalancedSequencer },
    hookTimeout: 60_000,
    testTimeout: 60_000,
    coverage: {
      enabled: false,
    },
  },
  oxc: {
    target: "node18",
  },
  resolve: {
    alias: {
      "@kaneo/email": resolve(
        __dirname,
        "../../tests/api-integration/mocks/email.ts",
      ),
      bcryptjs: resolve(
        __dirname,
        "../../tests/api-integration/mocks/bcryptjs.ts",
      ),
    },
  },
});
