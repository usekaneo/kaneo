import { setTimeout } from "node:timers/promises";
import { isTransientProviderError } from "../plugins/sync/transient-provider-error";

const MAX_RATE_LIMIT_DELAY_MS = 5_000;

export class ProviderImportRateLimitError extends Error {
  constructor(delay: number | null) {
    super(
      delay === null
        ? "Provider rate limit reached. Retry later."
        : `Provider rate limit reached. Retry in ${Math.max(1, Math.ceil(delay / 1000))} seconds.`,
    );
  }
}

export function rateLimitDelay(error: unknown): number | null | undefined {
  if (!error || typeof error !== "object") return undefined;
  const { status, response } = error as {
    status?: unknown;
    response?: { headers?: Record<string, unknown> };
  };
  if (status !== 403 && status !== 429) return undefined;

  const headers = response?.headers;
  const retryAfter = headers?.["retry-after"];
  if (typeof retryAfter === "string" && retryAfter.trim()) {
    const delay = /^\d+$/.test(retryAfter.trim())
      ? Number(retryAfter) * 1000
      : Date.parse(retryAfter) - Date.now();
    if (Number.isFinite(delay)) return Math.max(0, delay);
  }

  const reset = Number(headers?.["x-ratelimit-reset"]) * 1000;
  return reset > 0 && Number.isFinite(reset)
    ? Math.max(0, reset - Date.now())
    : null;
}

export async function readProviderPage<T>(read: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await read();
    } catch (error) {
      if (!isTransientProviderError(error)) throw error;

      const delay = rateLimitDelay(error);
      if (
        delay === null ||
        (delay !== undefined &&
          (attempt > 0 || delay > MAX_RATE_LIMIT_DELAY_MS))
      )
        throw new ProviderImportRateLimitError(delay);
      if (attempt > 0) throw error;

      await setTimeout(delay ?? 250);
    }
  }
}
