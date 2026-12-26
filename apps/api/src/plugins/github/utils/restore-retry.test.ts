import { expect, it } from "vite-plus/test";
import type { DeferredIssueEdit } from "./deferred-issue-edit";
import { githubRetryAt, isRestoreRetry } from "./restore-retry";

it("honors the later GitHub rate-limit reset without trusting invalid delays", () => {
  const now = 1_800_000_000_000;
  const retry = (headers: Record<string, string>) =>
    githubRetryAt({ response: { headers } }, now);
  expect(retry({ "retry-after": "120" })).toBe(now + 120_000);
  expect(retry({ "retry-after": new Date(now + 90_000).toUTCString() })).toBe(
    now + 90_000,
  );
  expect(
    retry({
      "retry-after": "10",
      "x-ratelimit-remaining": "0",
      "x-ratelimit-reset": "1800000020",
    }),
  ).toBe(now + 20_000);
  expect(
    retry({ "retry-after": "unknown", "x-ratelimit-reset": "1800000020" }),
  ).toBeUndefined();
});

it("recognizes pending state alongside other edits unless superseded by an incoming state", () => {
  const job: DeferredIssueEdit = {
    id: "job",
    scope: "scope",
    fields: ["description"],
    repairFields: ["title", "state"],
  };
  expect(isRestoreRetry(job)).toBe(true);
  expect(isRestoreRetry({ ...job, fields: ["state"] })).toBe(false);
});
