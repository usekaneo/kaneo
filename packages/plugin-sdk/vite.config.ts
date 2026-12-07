import { defineConfig } from "vite-plus";

export default defineConfig({
  run: {
    tasks: {
      compile: {
        command: "node scripts/build-cli.mjs",
        dependsOn: [
          "compile:lib",
          { task: "build", from: ["dependencies", "devDependencies"] },
        ],
        cache: false,
      },
      "compile:lib": {
        command: "node scripts/build-lib.mjs",
        dependsOn: [
          { task: "build", from: ["dependencies", "devDependencies"] },
        ],
        // Concurrent cache restores can remove or partially unpack shared outputs.
        cache: false,
      },
      "check:types": {
        command: "tsc -p tsconfig.json",
        dependsOn: [
          { task: "build", from: ["dependencies", "devDependencies"] },
        ],
        cache: false,
      },
      "test:run": {
        command: "vp test run --config vitest.config.ts",
        dependsOn: [
          { task: "build", from: ["dependencies", "devDependencies"] },
        ],
        cache: false,
      },
    },
  },
});
