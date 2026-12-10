import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const script = join(import.meta.dirname, "release-targets.mjs");

test("release promotion honors the newest stable release and major series", () => {
  const cwd = mkdtempSync(join(tmpdir(), "kaneo-release-targets-"));
  const git = (...args) =>
    execFileSync(
      "git",
      [
        "-c",
        "user.name=Test",
        "-c",
        "user.email=test@example.invalid",
        "-c",
        "commit.gpgsign=false",
        "-c",
        "core.hooksPath=/dev/null",
        ...args,
      ],
      { cwd, stdio: "pipe" },
    );
  try {
    git("init");
    git("commit", "--allow-empty", "-m", "fixture");
    for (const tag of ["v2.50.10", "v2.51.0", "v3.0.0-rc.1"]) git("tag", tag);
    writeFileSync(
      join(cwd, "gh"),
      '#!/bin/sh\nprintf "%s\\n" "$LATEST_RELEASE"\n',
      { mode: 0o755 },
    );
    const output = join(cwd, "output");
    const run = (branch, version, latest) => {
      rmSync(output, { force: true });
      return spawnSync(process.execPath, [script, version], {
        cwd,
        env: {
          ...process.env,
          PATH: `${cwd}:${process.env.PATH}`,
          GITHUB_REF: `refs/heads/${branch}`,
          GITHUB_REPOSITORY: "test/kaneo",
          GITHUB_OUTPUT: output,
          LATEST_RELEASE: latest,
        },
        encoding: "utf8",
      });
    };

    for (const [branch, version, latest, expected] of [
      ["main", "2.52.0", "v2.51.0", "latest=true\nmajor=2\nminor=2.52\n"],
      [
        "maintenance/2.51",
        "2.51.1",
        "v2.51.0",
        "latest=true\nmajor=2\nminor=2.51\n",
      ],
      [
        "maintenance/2.50",
        "2.50.11",
        "v2.51.0",
        "latest=false\nmajor=\nminor=2.50\n",
      ],
      [
        "maintenance/2.51",
        "2.51.1",
        "v3.0.0",
        "latest=false\nmajor=2\nminor=2.51\n",
      ],
    ]) {
      const result = run(branch, version, latest);
      assert.equal(result.status, 0, result.stderr);
      assert.equal(readFileSync(output, "utf8"), expected);
    }
    assert.notEqual(run("main", "2.51.1", "v2.51.2").status, 0);
  } finally {
    rmSync(cwd, { force: true, recursive: true });
  }
});
