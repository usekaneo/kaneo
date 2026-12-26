import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { promisify } from "node:util";

const workflow = await readFile(
  new URL("../../.github/workflows/publish-mcp.yml", import.meta.url),
  "utf8",
);
const step = workflow.slice(
  workflow.indexOf("- name: Publish to the MCP Registry"),
);
const registryUrl =
  "https://registry.modelcontextprotocol.io/v0/servers?search=io.github.usekaneo/kaneo";
const lookup = step
  .slice(
    step.indexOf("          curl"),
    step.indexOf(registryUrl) + registryUrl.length + 1,
  )
  .split("\n")
  .map((line) => line.slice(10))
  .join("\n");

test("registry retries discard interrupted JSON before checking for an existing version", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "kaneo-registry-test-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  let requests = 0;
  const expected = {
    servers: [
      { server: { name: "io.github.usekaneo/kaneo", version: "0.1.12" } },
    ],
  };
  const server = createServer((_request, response) => {
    if (++requests === 1) {
      response.writeHead(200, { "Content-Length": 1000 });
      response.flushHeaders();
      response.write('{"servers":[{"server":{"name":"interrupted');
      setTimeout(() => response.destroy(), 10);
      return;
    }
    response.end(JSON.stringify(expected));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const url = `http://127.0.0.1:${server.address().port}/servers`;
  await promisify(execFile)("bash", ["-c", lookup.replace(registryUrl, url)], {
    env: { ...process.env, RUNNER_TEMP: directory },
  });
  const body = await readFile(join(directory, "mcp-registry.json"), "utf8");
  assert.deepEqual(JSON.parse(body), expected);
});
