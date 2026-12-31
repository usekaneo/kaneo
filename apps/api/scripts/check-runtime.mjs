import assert from "node:assert/strict";
import { accessSync } from "node:fs";
import { registerTools } from "@kaneo/mcp/tools";
import { preparePlugin } from "@kaneo/plugin-loader";
import manifest from "../package.json" with { type: "json" };

// Run in both final images, where workspace links can point to missing build output.
const api = new URL("../", import.meta.url);
for (const name of Object.keys(manifest.dependencies)) {
  accessSync(new URL(`node_modules/${name}/package.json`, api));
  if (name.startsWith("@kaneo/"))
    accessSync(new URL(import.meta.resolve(name)));
}
accessSync(new URL(import.meta.resolve("@kaneo/gantt/web")));
accessSync(new URL("../../packages/cli/dist/kaneo.mjs", api));
assert.equal(typeof preparePlugin, "function");
assert.equal(typeof registerTools, "function");
