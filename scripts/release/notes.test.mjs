import assert from "node:assert/strict";
import childProcess from "node:child_process";
import { syncBuiltinESMExports } from "node:module";
import test from "node:test";
import { generateNotes } from "./notes.mjs";

test("a PR keeps breaking changes ahead of type rank in either commit order", async (t) => {
  const git = t.mock.method(childProcess, "execFileSync", () => "");
  syncBuiltinESMExports();
  t.after(() => {
    git.mock.restore();
    syncBuiltinESMExports();
  });
  t.mock.method(globalThis, "fetch", async () =>
    Response.json([{ number: 42, title: "Changes", user: { login: "sam" } }]),
  );
  const breaking = "abc\x00fix(api)!: remove field\x00\x1e";
  const fix = "abc\x00fix(api): correct field\x00\x1e";
  const feature = "def\x00feat: add field\x00\x1e";
  const context = {
    nextRelease: { gitHead: "HEAD" },
    env: { GITHUB_TOKEN: "fixture" },
  };
  const breakingNote = "### BREAKING CHANGES\n\n- **api:** remove field: #42";
  const featureNote = "### Features\n\n- add field: #42";
  for (const [log, expected] of [
    [breaking + feature, breakingNote],
    [feature + breaking, breakingNote],
    [fix + feature, featureNote],
    [feature + fix, featureNote],
  ]) {
    git.mock.mockImplementation(() => log);
    assert.equal(
      await generateNotes({}, context),
      `${expected}\n\n### Credits\n\nHuge thanks to @sam for helping!`,
    );
  }
});
