import assert from "node:assert/strict";
import { test } from "node:test";
import { scanFiles } from "./scan.mjs";
import { policy } from "./policy.mjs";
import { sourceFile as file } from "./test-fixtures.mjs";

const score = (text) => ({ prose: text, words: 30, score: 0.995 });
const read = async (entry) => entry.source;

test("requires distinct matching comment groups, including across files", async () => {
  const a = file("// First explanation.\nconst a = 1;");
  const b = file("// Different explanation.\nconst b = 2;", "other.ts");
  assert.equal((await scanFiles([a], read, score)).flagged, false);
  assert.equal((await scanFiles([a, b], read, score)).flagged, true);
  assert.equal(
    (await scanFiles([a, { ...a, filename: "copy.ts" }], read, score)).flagged,
    false,
  );
});

test("does not score existing comments, unsupported files or generated files", async () => {
  let scored = 0;
  const untouched = {
    filename: "source.ts",
    status: "modified",
    additions: 1,
    deletions: 1,
    patch: "@@ -2 +2 @@\n-const x = 1;\n+const x = 2;",
    source: "// Existing explanation.\nconst x = 2;",
  };
  const generated = file(
    "// @generated\n// A generated explanation.\nconst x = 1;",
    "generated.ts",
  );
  const ignored = [
    "source.py",
    "vendor/source.ts",
    "source.d.ts",
    "routeTree.gen.ts",
  ].map((name) => file("// Ignored explanation.", name));
  const result = await scanFiles(
    [untouched, generated, ...ignored],
    read,
    (text) => {
      scored++;
      return score(text);
    },
  );
  assert.equal(scored, 0);
  assert.equal(result.flagged, false);
});

test("scores below the threshold do not trigger the rule", async () => {
  const source = "// First explanation.\nconst x = 1;\n// Another explanation.";
  const result = await scanFiles([file(source)], read, (text) => ({
    ...score(text),
    score: 0.989,
  }));
  assert.equal(result.flagged, false);
});

test("limits or incomplete source fail the whole scan", async () => {
  await assert.rejects(
    scanFiles(
      Array.from({ length: policy.maxFiles + 1 }, (_, index) =>
        file("// Explanation.", `${index}.ts`),
      ),
      read,
      score,
    ),
    /Too many/,
  );
  await assert.rejects(
    scanFiles(
      [file("// Explanation.")],
      async () => " ".repeat(policy.maxFileBytes + 1),
      score,
    ),
    /limit/,
  );
  await assert.rejects(
    scanFiles([file("// Explanation.\nconst = broken;")], read, score),
  );
});
