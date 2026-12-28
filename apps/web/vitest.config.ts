import path from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite-plus";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    // Building jsdom per file took nearly half the run. VM contexts reuse the
    // worker and keep files isolated; forks rather than threads because tests
    // that set process.env.TZ need a real process.
    pool: "vmForks",
    // VM contexts can leak, so replace workers before they exhaust a CI runner.
    vmMemoryLimit: "640MB",
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.test.{ts,tsx}", "vite-plugins/**/*.test.ts"],
    coverage: {
      enabled: false,
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
      "@i18n": path.resolve(__dirname, "../../i18n"),
    },
  },
});
