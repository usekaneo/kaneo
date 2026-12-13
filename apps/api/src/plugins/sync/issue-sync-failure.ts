import { githubRetryAt } from "../github/utils/restore-retry";

// Provider errors may contain tokens, URLs and private issue bodies. Log
// only the caller's stage and fixed categories derived from the failure.
export function issueSyncFailure(error: unknown, stage: string) {
  const failure = error as {
    status?: unknown;
    response?: { status?: unknown };
    name?: unknown;
    code?: unknown;
  } | null;
  const raw = failure?.status ?? failure?.response?.status;
  const status =
    typeof raw === "number" && Number.isInteger(raw) && raw >= 400 && raw < 600
      ? raw
      : undefined;
  const retryAt = githubRetryAt(error);
  if (retryAt || status === 429)
    return { stage, category: "rate_limit", status, retryAt };
  if (status === 401 || status === 403)
    return { stage, category: "authorization", status };
  if (status === 404 || status === 410)
    return { stage, category: "not_found", status };
  if (status) return { stage, category: "provider", status };
  if (
    failure?.name === "TimeoutError" ||
    failure?.name === "AbortError" ||
    failure?.code === "ETIMEDOUT"
  )
    return { stage, category: "timeout" };
  if (
    failure?.code === "ECONNRESET" ||
    failure?.code === "ECONNREFUSED" ||
    failure?.code === "ENOTFOUND" ||
    failure?.code === "EAI_AGAIN"
  )
    return { stage, category: "network" };
  return { stage, category: "unexpected" };
}
