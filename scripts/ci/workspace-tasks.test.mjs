import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import test from "node:test";

function commands(plan) {
  return Object.values(plan).flatMap(({ package: directory, steps }) =>
    steps.flatMap((step) =>
      step.plan
        ? commands(step.plan)
        : [JSON.stringify([directory, step.program, step.args])],
    ),
  );
}

function dryRun(...args) {
  const output = execFileSync(
    "pnpm",
    ["exec", "vp", "run", "--dry-run", "--json", "--no-cache", ...args],
    { cwd: new URL("../../", import.meta.url), encoding: "utf8" },
  );
  return commands(JSON.parse(output).plan);
}

for (const task of ["build", "typecheck", "test", "test:integration"]) {
  test(`root ${task} runs every package command exactly once`, () => {
    // Package scripts can share prerequisites, so compare distinct commands.
    const expected = new Set(dryRun("--filter", "!kaneo", task));
    const actual = dryRun(task);
    assert.ok(expected.size > 0);
    assert.deepEqual(actual.sort(), [...expected].sort());
  });
}
