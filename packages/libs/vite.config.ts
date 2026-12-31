import { defineConfig } from "vite-plus";

export default defineConfig({
  run: {
    tasks: {
      "check:types": {
        command:
          "tsc --noEmit --incremental --checkers 2 --tsBuildInfoFile .cache/typecheck.tsbuildinfo -p tsconfig.json",
        dependsOn: [
          { task: "compile", from: ["dependencies", "devDependencies"] },
        ],
        // Typechecks read sources across the workspace and `auto` can't trace
        // tsc 7, so a cached result can be stale; always run them (like cli).
        cache: false,
      },
      "test:run": {
        command: "vp test run --config vitest.config.ts",
        dependsOn: [
          { task: "compile", from: ["dependencies", "devDependencies"] },
        ],
        cache: false,
      },
    },
  },
});
