// GitHub secondary limits can occur while primary quota is still available.
// Only the restore path uses this classifier; other providers keep their own policy.
export function githubRestoreRateLimitDelay(
  error: unknown,
  attempt = 0,
  now = Date.now(),
): number | undefined {
  if (!error || typeof error !== "object") return undefined;
  const { status, message, response } = error as {
    status?: unknown;
    message?: unknown;
    response?: {
      headers?: Record<string, unknown>;
      data?: { message?: unknown };
    };
  };
  if (status !== 403 && status !== 429) return undefined;
  const headers = response?.headers ?? {};
  const exhausted = String(headers["x-ratelimit-remaining"]) === "0";
  const retryAfter = headers["retry-after"];
  const secondary = /secondary rate limit|abuse detection/i.test(
    `${String(message ?? "")} ${String(response?.data?.message ?? "")}`,
  );
  if (status === 403 && !exhausted && retryAfter === undefined && !secondary)
    return undefined;

  const delays: number[] = [];
  if (typeof retryAfter === "string" || typeof retryAfter === "number") {
    const raw = String(retryAfter).trim();
    if (raw) {
      const delay = /^\d+$/.test(raw)
        ? Number(raw) * 1000
        : Date.parse(raw) - now;
      if (Number.isFinite(delay)) delays.push(Math.max(0, delay));
    }
  }
  if (exhausted) {
    const reset = Number(headers["x-ratelimit-reset"]) * 1000;
    if (reset > 0 && Number.isFinite(reset))
      delays.push(Math.max(0, reset - now));
  }
  if (delays.length > 0) return Math.max(...delays);
  // GitHub recommends at least one minute for secondary limits without a
  // Retry-After header, increasing the wait on subsequent failures.
  return 60_000 * 2 ** attempt;
}
