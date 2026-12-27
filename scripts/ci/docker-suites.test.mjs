import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";

test("either runtime suite can fail without skipping the other or its cleanup", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "kaneo-docker-suites-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, "scripts/ci"), { recursive: true });
  copyFileSync(
    join(import.meta.dirname, "gateway-env.sh"),
    join(dir, "scripts/ci/gateway-env.sh"),
  );
  function stub(file, body) {
    const path = join(dir, file);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, `#!/bin/bash\nset -eu\n${body}\n`, {
      mode: 0o700,
    });
  }
  stub("npm", 'test "$FAIL" != npm');
  stub("scripts/ui-review-bot/node_modules/.bin/playwright", "exit 0");
  stub(
    "docker",
    `[[ "$*" == "compose --env-file /dev/null -p $KANEO_CI_PROJECT "* ]]
case "$*" in
  *" port gateway "*)
    port=\${!#}
    if [[ "$KANEO_CI_PROJECT" == *-redis ]]; then port=$((port + 10000)); fi
    echo "127.0.0.1:$port" ;;
  *" up "*" postgres minio app") test -z "\${KANEO_CI_REDIS_URL:-}" ;;
  *" up "*" app second redis") test "$KANEO_CI_REDIS_URL" = redis://redis:6379 ;;
  *" down -v "*) echo "$KANEO_CI_PROJECT" >> stopped ;;
esac`,
  );
  stub(
    "node",
    `echo "$*" >> "$KANEO_CI_PROJECT.calls"
[[ "$FAIL" != redis || "$KANEO_CI_PROJECT" != *-redis ]]`,
  );
  const run = (action, fail = "") =>
    spawnSync("bash", [join(import.meta.dirname, "docker-suites.sh"), action], {
      cwd: dir,
      env: {
        PATH: `${dir}:/usr/bin:/bin`,
        FAIL: fail,
        RUNNER_TEMP: dir,
        SUITE: "runtime",
        KANEO_CI_PROJECT: "kaneo-ci-42-3-runtime",
        KANEO_CI_REDIS_URL: "redis://must-not-leak.invalid",
      },
      encoding: "utf8",
    });
  const read = (file) => readFileSync(join(dir, file), "utf8").trim();
  const setupFailed = run("test", "npm");
  assert.equal(setupFailed.status, 1, setupFailed.stderr);
  assert.match(setupFailed.stdout, /runtime test failed/);
  assert.doesNotMatch(setupFailed.stdout, /redis test failed/);
  assert.equal(
    read("kaneo-ci-42-3-runtime-redis.calls"),
    "scripts/ci/realtime.mjs http://127.0.0.1:25173 http://127.0.0.1:25174",
  );
  const redisFailed = run("test", "redis");
  assert.equal(redisFailed.status, 1, redisFailed.stderr);
  assert.match(redisFailed.stdout, /redis test failed/);
  assert.doesNotMatch(redisFailed.stdout, /runtime test failed/);
  assert.deepEqual(read("kaneo-ci-42-3-runtime.calls").split("\n"), [
    "scripts/ci/browser.mjs http://127.0.0.1:15173",
    "scripts/ci/realtime.mjs http://127.0.0.1:15173",
  ]);
  assert.equal(run("test").status, 0);
  assert.equal(run("down").status, 0);
  assert.deepEqual(read("stopped").split("\n").sort(), [
    "kaneo-ci-42-3-runtime",
    "kaneo-ci-42-3-runtime-redis",
  ]);
});
