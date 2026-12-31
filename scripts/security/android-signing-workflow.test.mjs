import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { parse } from "yaml";

const workflow = parse(
  readFileSync(
    new URL("../../.github/workflows/android.yml", import.meta.url),
    "utf8",
  ),
);
const { apk, "release-apk": release } = workflow.jobs;
const debugBuild = apk.steps.find(
  (step) => step.name === "Build the debug-signed APK",
);
const releaseBuild = release.steps.find(
  (step) => step.name === "Build the release-signed APK",
);

function run(script, env, cwd) {
  return spawnSync(
    "bash",
    ["--noprofile", "--norc", "-eo", "pipefail", "-c", script],
    {
      cwd,
      encoding: "utf8",
      env: {
        PATH: `${dirname(process.execPath)}:/usr/bin:/bin:/opt/homebrew/bin`,
        ...env,
      },
    },
  );
}

test("only main dispatch jobs target the Android signing environment", () => {
  assert.deepEqual(Object.keys(workflow.on).sort(), [
    "pull_request",
    "workflow_dispatch",
  ]);
  assert.equal(apk.if, "github.event_name == 'pull_request'");
  assert.equal(apk.environment, undefined);
  assert.equal(apk.env.SIGNED_WITH, "debug");
  assert.equal(debugBuild.env.KANEO_ANDROID_KEYSTORE, "");
  assert.equal(
    release.if,
    "github.event_name == 'workflow_dispatch' && github.ref == 'refs/heads/main'",
  );
  assert.equal(release.environment, "android-release");
  assert.equal(release.env.SIGNED_WITH, "release");
  assert.deepEqual(
    Object.entries(workflow.jobs)
      .filter(
        ([, job]) =>
          job.environment || JSON.stringify(job).includes("secrets."),
      )
      .map(([name]) => name),
    ["release-apk"],
  );
  assert.deepEqual(
    release.steps.filter((step) => JSON.stringify(step).includes("secrets.")),
    [releaseBuild],
  );
  assert.deepEqual(releaseBuild.env, {
    KEYSTORE_BASE64: `\${{ secrets.ANDROID_KEYSTORE_BASE64 }}`,
    KANEO_ANDROID_KEYSTORE_PASSWORD: `\${{ secrets.ANDROID_KEYSTORE_PASSWORD }}`,
    KANEO_ANDROID_KEY_ALIAS: `\${{ secrets.ANDROID_KEY_ALIAS }}`,
    KANEO_ANDROID_KEY_PASSWORD: `\${{ secrets.ANDROID_KEY_PASSWORD }}`,
  });
});

test("the first release step requires the exact main branch and manual event", () => {
  for (const [event, ref, status] of [
    ["workflow_dispatch", "refs/heads/main", 0],
    ["workflow_dispatch", "refs/heads/Main", 1],
    ["workflow_dispatch", "refs/heads/feature", 1],
    ["workflow_dispatch", "refs/tags/main", 1],
    ["pull_request", "refs/pull/2259/merge", 1],
    ["push", "refs/heads/main", 1],
  ]) {
    const result = run(release.steps[0].run, {
      GITHUB_EVENT_NAME: event,
      GITHUB_REF: ref,
    });
    assert.equal(result.status, status, `${event} ${ref}: ${result.stderr}`);
  }
});

test("the release build uses only complete dummy credentials and removes the temp key", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "kaneo-android-signing-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const runnerTemp = join(dir, "runner-temp");
  mkdirSync(runnerTemp);
  writeFileSync(
    join(dir, "gradlew"),
    `#!/bin/bash
set -eu
test "$*" = "assembleRelease --no-daemon"
test "$(cat "$KANEO_ANDROID_KEYSTORE")" = "dummy keystore"
test "$KANEO_ANDROID_KEYSTORE_PASSWORD" = "dummy store password"
test "$KANEO_ANDROID_KEY_ALIAS" = "dummy alias"
test "$KANEO_ANDROID_KEY_PASSWORD" = "dummy key password"
test -z "\${KEYSTORE_BASE64+x}"
echo "dummy Gradle ran"
exit "\${DUMMY_GRADLE_STATUS:-0}"
`,
    { mode: 0o700 },
  );
  const credentials = {
    KEYSTORE_BASE64: Buffer.from("dummy keystore").toString("base64"),
    KANEO_ANDROID_KEYSTORE_PASSWORD: "dummy store password",
    KANEO_ANDROID_KEY_ALIAS: "dummy alias",
    KANEO_ANDROID_KEY_PASSWORD: "dummy key password",
  };
  const build = (overrides) =>
    run(
      releaseBuild.run,
      { RUNNER_TEMP: runnerTemp, ...credentials, ...overrides },
      dir,
    );

  for (const status of [0, 42]) {
    const result = build({ DUMMY_GRADLE_STATUS: String(status) });
    assert.equal(result.status, status, result.stderr);
    assert.equal(result.stdout, "dummy Gradle ran\n");
    assert.deepEqual(readdirSync(runnerTemp), []);
  }
  for (const key of Object.keys(credentials)) {
    const result = build({ [key]: "" });
    assert.equal(result.status, 1, key);
    assert.match(result.stdout, /Configure all four Android signing secrets/);
    assert.deepEqual(readdirSync(runnerTemp), []);
  }
  const invalid = build({ KEYSTORE_BASE64: "dGVzdA==!" });
  assert.equal(invalid.status, 1);
  assert.match(invalid.stdout, /must contain a base64-encoded keystore/);
  assert.deepEqual(readdirSync(runnerTemp), []);
});

test("PR APKs keep the debug suffix and official APKs keep the release name", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "kaneo-android-artifact-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const androidOutput = join(dir, "android/app/build/outputs/apk/release");
  mkdirSync(androidOutput, { recursive: true });
  writeFileSync(
    join(dir, "app.json"),
    JSON.stringify({
      expo: { version: "1.2.3", android: { versionCode: 42 } },
    }),
  );

  for (const [job, suffix] of [
    [apk, "-debug-signed"],
    [release, ""],
  ]) {
    const step = job.steps.find((step) => step.id === "apk");
    const output = join(dir, "output");
    writeFileSync(output, "");
    writeFileSync(join(androidOutput, "app-release.apk"), "dummy APK");
    const result = run(
      step.run,
      {
        SIGNED_WITH: job.env.SIGNED_WITH,
        RUNNER_TEMP: dir,
        GITHUB_OUTPUT: output,
        GITHUB_STEP_SUMMARY: join(dir, "summary"),
      },
      dir,
    );
    assert.equal(result.status, 0, result.stderr);
    const name = `kaneo-1.2.3-42${suffix}`;
    assert.equal(readFileSync(output, "utf8"), `name=${name}\n`);
    assert.equal(readFileSync(join(dir, `${name}.apk`), "utf8"), "dummy APK");
  }
});
