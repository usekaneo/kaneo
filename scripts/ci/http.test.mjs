import assert from "node:assert/strict";
import test from "node:test";
import { Client, ready } from "./http.mjs";

test("readiness probes stay on the validated loopback origin", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ status: "ok" }),
  );
  await assert.rejects(ready("http://example.invalid"), /loopback/);
  await ready("http://127.0.0.1:8080/");
  assert.equal(fetch.mock.callCount(), 1);
  const [url, options] = fetch.mock.calls[0].arguments;
  assert.equal(url, "http://127.0.0.1:8080/api/health");
  assert.equal(options.redirect, "error");
});

test("the fixture client reads the response once, including on failure", async (t) => {
  const client = new Client("http://127.0.0.1:8080");
  const ok = Response.json({ id: 1 });
  const clone = t.mock.method(ok, "clone");
  const failed = new Response("unavailable", { status: 503 });
  const responses = [ok, failed];
  t.mock.method(globalThis, "fetch", async () => responses.shift());
  assert.deepEqual(await client.json("/api/project"), { id: 1 });
  assert.equal(clone.mock.callCount(), 0);
  await assert.rejects(
    client.json("/api/project"),
    /GET \/api\/project: 503 unavailable/,
  );
  assert.ok(failed.bodyUsed);
});
