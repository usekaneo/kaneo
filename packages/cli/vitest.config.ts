import { defineConfig } from "vite-plus";

export default defineConfig({
  test: {
    globals: false,
    environment: "node",
    // VM pools change how the CLI recognizes errors from node:fs.
    pool: "threads",
    include: ["src/**/*.test.ts"],
  },
});
