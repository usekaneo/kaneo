import { defineConfig } from "vite-plus";

export default defineConfig({
  run: {
    tasks: {
      compile: {
        command: "kaneo-plugin build --human",
        dependsOn: [
          { task: "compile", from: ["dependencies", "devDependencies"] },
        ],
        cache: {
          input: [
            { auto: true },
            "src/**",
            "package.json",
            "tsconfig.json",
            "vite.config.ts",
            { pattern: "pnpm-lock.yaml", base: "workspace" },
          ],
          output: ["dist/**"],
        },
      },
      "test:run": {
        command: "vp test run",
        dependsOn: [
          { task: "compile", from: ["dependencies", "devDependencies"] },
        ],
        cache: false,
      },
    },
  },
});
