import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { classifyBrowserStack } from "./browserstack-change-classification.mjs";

const sha = (char) => char.repeat(40);
const now = Date.parse("2026-10-24T12:00:00Z");
const push = {
  ref: "refs/heads/main",
  after: sha("b"),
  before: sha("a"),
  forced: false,
  deleted: false,
  repository: { full_name: "owner/repo" },
};
const base = {
  eventName: "push",
  ref: "refs/heads/main",
  sha: sha("b"),
  runId: "20",
  runAttempt: "1",
  event: push,
  repository: "owner/repo",
  token: "secret",
  now,
};
const run = {
  id: 10,
  run_attempt: 1,
  event: "push",
  status: "completed",
  conclusion: "success",
  head_branch: "main",
  head_sha: sha("a"),
  path: ".github/workflows/browserstack.yml",
  repository: push.repository,
  head_repository: push.repository,
};
const step = {
  name: "Run browser smoke tests",
  status: "completed",
  conclusion: "success",
  completed_at: new Date(now - 60_000).toISOString(),
};
const job = {
  id: 99,
  run_id: run.id,
  run_attempt: run.run_attempt,
  head_sha: run.head_sha,
  status: "completed",
  conclusion: "success",
  name: "smoke",
  steps: [step],
};
const validComparison = {
  status: "ahead",
  ahead_by: 1,
  behind_by: 0,
  total_commits: 1,
  base_commit: { sha: sha("a") },
  merge_base_commit: { sha: sha("a") },
  commits: [{ sha: sha("b") }],
  files: [{ filename: "docs/page.md", status: "modified" }],
};

function fakeApi({
  runs = [run],
  jobs = { 10: job },
  compare = validComparison,
  status = 200,
} = {}) {
  return async (url, options) => {
    const { origin, pathname } = new URL(url);
    assert.equal(origin, "https://api.github.com");
    assert.equal(options.redirect, "error");
    if (pathname.endsWith("/actions/workflows/browserstack.yml/runs")) {
      return Response.json(
        { total_count: runs.length, workflow_runs: runs },
        { status },
      );
    }
    const match = pathname.match(/\/actions\/runs\/(\d+)\/attempts\/1\/jobs$/);
    if (match) {
      const proof = jobs[match[1]];
      return Response.json({ total_count: 1, jobs: proof ? [proof] : [] });
    }
    if (pathname.endsWith(`/compare/${run.head_sha}...${base.sha}`))
      return Response.json(compare);
    throw new Error(`Unexpected route: ${pathname}`);
  };
}

test("fresh push, scheduled and manual validations allow a docs change", async () => {
  for (const baseline of [
    run,
    { ...run, event: "schedule", path: `${run.path}@refs/heads/main` },
    { ...run, event: "workflow_dispatch" },
  ]) {
    const request = fakeApi({ runs: [baseline] });
    const result = await classifyBrowserStack({ ...base, request });
    assert.equal(result.skip, true, baseline.event);
    assert.equal(result.baselineSha, run.head_sha);
  }
});

test("the current run cannot supply its own baseline as a string ID", async () => {
  const request = fakeApi({
    runs: [{ ...run, id: base.runId }],
    jobs: { [base.runId]: { ...job, run_id: base.runId } },
  });
  assert.equal((await classifyBrowserStack({ ...base, request })).skip, false);
});

test("runtime changes, bare paths and unsafe renames require full validation", async () => {
  for (const file of [
    { filename: "apps/api/main.ts", status: "modified" },
    "docs/a.md",
    {
      filename: "docs/a.md",
      status: "renamed",
      previous_filename: "apps/api/a.md",
    },
  ]) {
    const compare = { ...validComparison, files: [file] };
    const request = fakeApi({ compare });
    assert.equal(
      (await classifyBrowserStack({ ...base, request })).skip,
      false,
    );
  }
});

test("only an original main push with matching metadata can query history", async (t) => {
  const request = t.mock.fn(fakeApi());
  for (const context of [
    { eventName: "workflow_dispatch" },
    { eventName: "schedule" },
    { runAttempt: "2" },
    { ref: "refs/heads/other" },
    { event: { ...push, ref: "refs/heads/other" } },
    { event: { ...push, forced: true } },
    { event: { ...push, deleted: true } },
    { event: { ...push, after: sha("c") } },
    { event: { ...push, repository: { full_name: "fork/repo" } } },
    { runId: true },
    { runAttempt: true },
    { token: "" },
  ]) {
    const result = await classifyBrowserStack({ ...base, ...context, request });
    assert.equal(result.skip, false, JSON.stringify(context));
  }
  assert.equal(request.mock.callCount(), 0);
});

test("skipped smoke runs never extend the 24-hour validation window", async () => {
  const recent = { ...run, id: 11, head_sha: sha("c") };
  const skipped = {
    ...job,
    run_id: recent.id,
    head_sha: recent.head_sha,
    steps: [
      { ...step, name: "Classify BrowserStack changes" },
      { ...step, conclusion: "skipped", completed_at: null },
    ],
  };
  for (const [age, expected] of [
    [60_000, true],
    [86_400_000, false],
  ]) {
    const completed_at = new Date(now - age).toISOString();
    const request = fakeApi({
      runs: [recent, run],
      jobs: { 11: skipped, 10: { ...job, steps: [{ ...step, completed_at }] } },
    });
    const result = await classifyBrowserStack({ ...base, request });
    assert.equal(result.skip, expected, String(age));
    if (expected) assert.equal(result.baselineSha, run.head_sha);
  }
});

test("a failed or cancelled run invalidates older green evidence", async () => {
  for (const conclusion of ["cancelled", "failure"]) {
    const latest = { ...run, id: 11, event: "schedule", conclusion };
    const request = fakeApi({
      runs: [latest, run],
      jobs: { 11: { ...job, run_id: latest.id }, 10: job },
    });
    assert.equal(
      (await classifyBrowserStack({ ...base, request })).skip,
      false,
    );
  }
});

test("untrusted history and incomplete or mismatched smoke jobs require validation", async () => {
  const future = new Date(now + 1).toISOString();
  for (const evidence of [
    { status: 403 },
    { runs: [{ ...run, path: ".github/workflows/other.yml" }] },
    { runs: [{ ...run, head_repository: { full_name: "fork/repo" } }] },
    { jobs: {} },
    { jobs: { 10: { ...job, run_id: 11 } } },
    { jobs: { 10: { ...job, run_attempt: 2 } } },
    { jobs: { 10: { ...job, steps: [{ ...step, completed_at: null }] } } },
    { jobs: { 10: { ...job, steps: [{ ...step, completed_at: future }] } } },
  ]) {
    const request = fakeApi(evidence);
    assert.equal(
      (await classifyBrowserStack({ ...base, request })).skip,
      false,
      JSON.stringify(evidence),
    );
  }
});

test("CLI reports fallback reasons while keeping credentials and payloads private", async () => {
  const token = "TOKEN_FIXTURE_MUST_STAY_PRIVATE";
  const payload = "API_PAYLOAD_FIXTURE_MUST_STAY_PRIVATE";
  const errorText = JSON.stringify(`${token} ${payload}`);
  const cases = [
    {
      name: "API rejection",
      preload: `globalThis.fetch = async () => { throw new Error(${errorText}); };`,
      reason: "api-or-budget-error",
    },
    {
      name: "invalid API JSON",
      preload: `globalThis.fetch = async () => new Response(${JSON.stringify(payload)}, { status: 200 });`,
      reason: "api-or-budget-error",
    },
    {
      name: "invalid event JSON",
      preload: `globalThis.fetch = async () => { throw new Error(${errorText}); };`,
      event: payload,
      reason: "invalid-event",
    },
  ];
  for (const scenario of cases) {
    const directory = await mkdtemp(join(tmpdir(), "browserstack-log-cli-"));
    try {
      const eventPath = join(directory, "event.json");
      const outputPath = join(directory, "output.txt");
      const preloadPath = join(directory, "preload.mjs");
      await writeFile(eventPath, scenario.event ?? JSON.stringify(push));
      await writeFile(preloadPath, scenario.preload);
      const child = spawnSync(
        process.execPath,
        [
          "--import",
          preloadPath,
          fileURLToPath(
            new URL(
              "./browserstack-change-classification.mjs",
              import.meta.url,
            ),
          ),
        ],
        {
          encoding: "utf8",
          timeout: 15_000,
          env: {
            ...process.env,
            GITHUB_EVENT_NAME: "push",
            GITHUB_REF: "refs/heads/main",
            GITHUB_SHA: sha("b"),
            GITHUB_RUN_ID: "20",
            GITHUB_RUN_ATTEMPT: "1",
            GITHUB_EVENT_PATH: eventPath,
            GITHUB_REPOSITORY: "owner/repo",
            GITHUB_TOKEN: token,
            GITHUB_OUTPUT: outputPath,
          },
        },
      );
      assert.equal(child.status, 0, `${scenario.name}: ${child.stderr}`);
      assert.equal(
        await readFile(outputPath, "utf8"),
        "skip_browserstack=false\n",
        scenario.name,
      );
      assert.ok(
        child.stdout.includes(scenario.reason),
        `${scenario.name}: missing fallback reason`,
      );
      const logs = child.stdout + child.stderr;
      assert.ok(!logs.includes(token), `${scenario.name}: token leaked`);
      assert.ok(
        !logs.includes(payload),
        `${scenario.name}: response payload leaked`,
      );
    } finally {
      await rm(directory, { recursive: true });
    }
  }
});

test("divergent, incomplete and inconsistent comparisons require full validation", async () => {
  const cases = [
    { ...validComparison, ahead_by: 2 },
    { ...validComparison, truncated: true },
    { ...validComparison, incomplete_results: true },
    { ...validComparison, status: "diverged", behind_by: 1 },
    { ...validComparison, base_commit: { sha: sha("c") } },
    { ...validComparison, merge_base_commit: { sha: sha("c") } },
    {
      ...validComparison,
      total_commits: 251,
      ahead_by: 251,
      commits: Array.from({ length: 251 }, () => ({ sha: sha("b") })),
    },
    { ...validComparison, total_commits: 2, ahead_by: 2 },
    { ...validComparison, commits: [{ sha: sha("c") }] },
    {
      ...validComparison,
      files: Array.from({ length: 300 }, () => ({
        filename: "docs/a.md",
        status: "modified",
      })),
    },
  ];
  for (const compare of cases)
    assert.equal(
      (await classifyBrowserStack({ ...base, request: fakeApi({ compare }) }))
        .skip,
      false,
    );
});
