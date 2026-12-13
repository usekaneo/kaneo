import type { DeferredIssueEdit } from "./deferred-issue-edit";

// Other fields can join this job while GitHub is unavailable. An inbound
// state edit, however, supersedes the older outbound repair.
export function isRestoreRetry(job: DeferredIssueEdit) {
  return (
    !job.fields.includes("state") &&
    job.repairFields?.includes("state") === true
  );
}

export function githubRetryAt(error: unknown, now = Date.now()) {
  const headers = (
    error as { response?: { headers?: Record<string, string> } } | null
  )?.response?.headers;
  if (!headers) return;
  const seconds = Number(headers["retry-after"]);
  const delay = Number.isFinite(seconds)
    ? now + seconds * 1000
    : Date.parse(headers["retry-after"] ?? "");
  const reset =
    headers["x-ratelimit-remaining"] === "0"
      ? Number(headers["x-ratelimit-reset"]) * 1000
      : 0;
  const retryAt = Math.max(
    Number.isFinite(delay) ? delay : 0,
    Number.isFinite(reset) ? reset : 0,
  );
  if (retryAt > now) return retryAt;
}
