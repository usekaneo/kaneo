import { defineConfig } from "vite-plus";

export default defineConfig({
  test: {
    environment: "node",
    pool: "threads",
    include: ["../../tests/api/**/*.test.ts", "src/**/*.test.ts"],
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
