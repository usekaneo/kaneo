import assert from "node:assert/strict";
import { test } from "node:test";
import { checkPublishedPackage, readNpmView } from "./npm-checks.mjs";

const entry = { package: "kaneo-plugin-example", kaneo: ">=2.29.0 <3" };

const manifest = {
  name: "kaneo-plugin-example",
  version: "1.0.0",
  keywords: ["kaneo", "kaneo-plugin"],
  engines: { kaneo: ">=2.29.0 <3" },
  exports: { "./server": "./dist/server.js" },
  dist: { attestations: { provenance: {} } },
};

test("reports each missing plugin requirement as an error", () => {
  const { errors } = checkPublishedPackage(entry, {
    name: "kaneo-plugin-example",
    version: "1.0.0",
    keywords: ["kaneo"],
    exports: { "./web": { types: "./dist/web/index.d.ts" } },
    scripts: { postinstall: "node setup.js", preinstall: "node check.js" },
  });
  assert.deepEqual(errors, [
    '"keywords" does not include "kaneo-plugin"',
    '"engines.kaneo" is not declared',
    '"exports" has no usable "./server" or "./web" entry',
    "has install scripts: preinstall, postinstall",
  ]);
});

test("rejects entries that point outside the package", () => {
  for (const [key, target] of [
    ["./server", "../server.js"],
    ["./server", ".\\..\\server.js"],
    ["./web", { import: "/dist/web/index.js" }],
    ["./web", { default: "./dist/../../web/index.js" }],
  ]) {
    assert.deepEqual(
      checkPublishedPackage(entry, { ...manifest, exports: { [key]: target } })
        .errors,
      [`Export "${key}" must point to a file inside the package`],
      JSON.stringify(target),
    );
  }
});

test("accepts a conditional web export when the server entry is disabled", () => {
  const exports = {
    "./server": null,
    "./web": {
      import: { default: "./dist/web/index.js" },
      default: "../bad.js",
    },
  };
  assert.deepEqual(checkPublishedPackage(entry, { ...manifest, exports }), {
    errors: [],
    warnings: [],
  });
});

test("rejects an invalid engines range", () => {
  const { errors } = checkPublishedPackage(entry, {
    ...manifest,
    engines: { kaneo: "latest" },
  });
  assert.deepEqual(errors, [
    '"engines.kaneo" is "latest", which is not a semver range',
  ]);
});

test("warns without failing on missing provenance or a different range", () => {
  const result = checkPublishedPackage(entry, {
    ...manifest,
    engines: { kaneo: ">=2.30.0 <3" },
    dist: { integrity: "sha512-test" },
  });
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.warnings, [
    '"engines.kaneo" is ">=2.30.0 <3" but the catalog lists ">=2.29.0 <3"',
    "was published without npm provenance",
  ]);
});

test("reads npm view output", () => {
  assert.deepEqual(readNpmView(JSON.stringify(manifest)), { manifest });
  assert.deepEqual(
    readNpmView(JSON.stringify([{ version: "0.9.0" }, manifest])),
    { manifest },
  );
  assert.deepEqual(
    readNpmView(
      JSON.stringify({ error: { code: "E404", summary: "Not Found" } }),
    ),
    { notFound: true },
  );
  assert.deepEqual(
    readNpmView(
      JSON.stringify({ error: { code: "ETIMEDOUT", summary: "timed out" } }),
    ),
    { error: "timed out" },
  );
  assert.deepEqual(readNpmView("", "npm is not installed"), {
    error: "npm is not installed",
  });
  assert.deepEqual(readNpmView(JSON.stringify(manifest), "command failed"), {
    error: "command failed",
  });
});
