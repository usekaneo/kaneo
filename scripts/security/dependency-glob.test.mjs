import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { dirname } from "node:path";
import test from "node:test";

const mobileRequire = createRequire(
  new URL("../../apps/mobile/package.json", import.meta.url),
);
const expoRequire = createRequire(mobileRequire.resolve("expo/package.json"));
const cliRequire = createRequire(expoRequire.resolve("@expo/cli/package.json"));
const globRequire = createRequire(cliRequire.resolve("glob"));

test("the glob override supports the async and sync calls used by Expo", async () => {
  const { glob, sync } = cliRequire("glob");
  const options = { cwd: dirname(mobileRequire.resolve("expo/package.json")) };
  const pattern = "package.@(json|yml)";
  assert.deepEqual(await glob(pattern, options), ["package.json"]);
  assert.deepEqual(sync(pattern, options), ["package.json"]);
});

test("glob preprocessing cannot amplify a small pattern without a bound", () => {
  const entry = globRequire.resolve("minimatch");
  const code = `const {Minimatch}=require(${JSON.stringify(entry)});new Minimatch(Array(22).fill('**/..').join('/')+'/file',{optimizationLevel:2});process.stdout.write('completed');`;
  const child = spawnSync(process.execPath, ["-e", code], {
    timeout: 5000,
    maxBuffer: 4096,
    encoding: "utf8",
  });
  assert.equal(child.error, undefined, child.error?.message);
  assert.equal(child.status, 0, child.stderr);
  assert.equal(child.stdout, "completed");
});
