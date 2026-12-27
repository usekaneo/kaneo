import { defaultExclude, defineConfig } from "vite-plus";

// Changing TZ only affects the local clock in a process, not a worker thread.
const timeZoneTests = ["src/task/due-date-expiration.test.ts"];

export default defineConfig({
  test: {
    environment: "node",
    projects: [
      {
        test: {
          name: "api",
          pool: "threads",
          include: ["../../tests/api/**/*.test.ts", "src/**/*.test.ts"],
          exclude: [...defaultExclude, ...timeZoneTests],
        },
      },
      { test: { name: "api-timezone", pool: "forks", include: timeZoneTests } },
    ],
    coverage: {
      enabled: false,
      provider: "v8",
      reporter: ["text", "html"],
      reportsDirectory: "./coverage",
    },
  },
  oxc: {
    target: "node18",
  },
});
