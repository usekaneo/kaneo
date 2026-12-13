import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { text } from "node:stream/consumers";
import { test } from "node:test";

const entrypoint = readFileSync(
  new URL("../../deploy/kaneo-entrypoint.sh", import.meta.url),
  "utf8",
)
  .replace(/^\/docker-entrypoint\.d\/.*$/gm, "")
  .replace(
    "node --enable-source-maps /app/apps/api/dist/index.js",
    "node child.mjs api",
  )
  .replace(/^until wget .*; do$/m, "until [ -f api-port ]; do")
  .replace(/^nginx /m, "node child.mjs nginx ");

// Exercise the real signal traps with two disposable processes. The proxy
// closes immediately on TERM and drains its upstream response on QUIT.
const child = `
import { readFileSync, writeFileSync } from "node:fs";
import { createServer, request } from "node:http";
const host = "127.0.0.1";
if (process.argv[2] === "api") {
  let response;
  const server = createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    if (body !== "attachment") throw new Error("Missing request body");
    response = res;
    console.log("writing");
  });
  process.once("SIGTERM", () => {
    console.log("api TERM");
    server.close();
    setTimeout(() => response?.end("saved"), 50);
  });
  server.listen(0, host, () => writeFileSync("api-port", String(server.address().port)));
} else {
  if (process.env.FAIL_PROXY) process.exit(37);
  const port = Number(readFileSync("api-port", "utf8"));
  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) {
      chunks.push(chunk);
      if (chunks.length === 1) console.log("buffering");
    }
    const upstream = request({ host, port, method: "POST", agent: false }, (reply) => reply.pipe(res));
    upstream.end(Buffer.concat(chunks));
  });
  process.on("SIGTERM", () => process.exit(42));
  process.once("SIGQUIT", () => {
    console.log("nginx QUIT");
    server.close(() => console.log("proxy drained"));
  });
  server.listen(0, host, () => console.log("proxy-port " + server.address().port));
}
`;

async function supervise({ failProxy = false, stopMidUpload = false } = {}) {
  const cwd = mkdtempSync(join(tmpdir(), "kaneo-entrypoint-stop-"));
  try {
    writeFileSync(join(cwd, "child.mjs"), child);
    const shell = spawn("sh", ["-c", entrypoint], {
      cwd,
      env: {
        PATH: process.env.PATH,
        DATABASE_URL: "unused",
        AUTH_SECRET: "unused",
        FAIL_PROXY: failProxy ? "yes" : "",
      },
      timeout: 6_000,
    });
    let upload;
    let response;
    const log = [];
    createInterface({ input: shell.stdout }).on("line", (line) => {
      log.push(line);
      if (line.startsWith("proxy-port ")) {
        upload = request("http://127.0.0.1:" + line.split(" ")[1], {
          method: "POST",
          agent: false,
          signal: AbortSignal.timeout(4_000),
        });
        response = once(upload, "response")
          .then(([reply]) => text(reply))
          .catch((error) => error);
        if (stopMidUpload) upload.write("attach");
        else upload.end("attachment");
      }
      if (line === (stopMidUpload ? "buffering" : "writing"))
        shell.kill("SIGTERM");
      if (stopMidUpload && line === "nginx QUIT") {
        setTimeout(() => upload.end("ment"), 300);
      }
    });
    const [status] = await once(shell, "close");
    return { status, log, response: await response };
  } finally {
    rmSync(cwd, { force: true, recursive: true });
  }
}

test("a planned stop lets nginx finish an accepted API response", async () => {
  const { status, log, response } = await supervise();
  assert.equal(status, 0, log.join("\n"));
  assert.equal(response, "saved");
  assert.ok(log.includes("nginx QUIT"));
  assert.ok(log.includes("api TERM"));
  assert.ok(log.includes("proxy drained"));
});

test("an unexpected nginx exit still stops the API and preserves the failure", async () => {
  const { status, log } = await supervise({ failProxy: true });
  assert.equal(status, 37, log.join("\n"));
  assert.ok(log.includes("api TERM"));
});

test("a planned stop lets nginx finish buffering a chunked upload before the API drain", async () => {
  const { status, log, response } = await supervise({ stopMidUpload: true });
  assert.equal(status, 0, log.join("\n"));
  assert.equal(response, "saved");
  assert.ok(log.indexOf("buffering") < log.indexOf("nginx QUIT"));
  assert.ok(log.indexOf("nginx QUIT") < log.indexOf("writing"));
  assert.ok(log.indexOf("writing") < log.indexOf("api TERM"));
});

test("nginx checks the full request size before calling bundled API handlers", () => {
  const nginx = readFileSync(
    new URL("../../apps/web/nginx.kaneo.conf", import.meta.url),
    "utf8",
  );
  const api = nginx.match(/location \/api\/ \{([^}]+)\}/)?.[1] ?? "";
  assert.match(api, /proxy_http_version 1\.1;/);
  assert.match(nginx, /^\s*client_max_body_size 25m;/m);
  assert.match(api, /^\s*proxy_request_buffering on;/m);
});
