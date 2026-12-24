import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import test from "node:test";

const web = resolve(import.meta.dirname, "../../apps/web");

test("the web image access log omits query strings and Referer queries", () => {
  const result = spawnSync(
    "docker",
    [
      "run",
      "--rm",
      "--pull=never",
      "--network=none",
      "--mount",
      `type=bind,source=${web}/nginx.main.conf,target=/etc/nginx/nginx.conf,readonly`,
      "--mount",
      `type=bind,source=${web}/nginx.conf,target=/tmp/default.conf,readonly`,
      "--entrypoint",
      "sh",
      "nginx:1.30.6-alpine",
      "-euc",
      `
mkdir -p /var/lib/kaneo/html /var/lib/kaneo/nginx/conf.d
cp /tmp/default.conf /var/lib/kaneo/nginx/conf.d/default.conf
echo shell > /var/lib/kaneo/html/index.html
nginx
base=http://127.0.0.1:5173
wget -qO /dev/null "$base/auth/reset-password?token=secret-token"
wget -qO /dev/null --header "Referer: https://kaneo.test/auth/verify-otp?email=secret@example.com" "$base/assets/app.js"
wget -qO /dev/null "$base/dashboard"
nginx -s quit
`,
    ],
    { encoding: "utf8", timeout: 30_000 },
  );

  assert.equal(result.status, 0, result.stderr);
  assert.doesNotMatch(result.stdout + result.stderr, /secret/);
  assert.match(
    result.stdout,
    /"GET \/auth\/reset-password HTTP\/1\.1" 200 \d+ "-"/,
  );
  assert.match(
    result.stdout,
    /"GET \/assets\/app\.js HTTP\/1\.1" 200 \d+ "https:\/\/kaneo\.test\/auth\/verify-otp"/,
  );
  assert.match(result.stdout, /"GET \/dashboard HTTP\/1\.1" 200 \d+ "-"/);
});
