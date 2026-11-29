import { setTimeout } from "node:timers/promises";
import { isTransientProviderError } from "../plugins/sync/transient-provider-error";

export async function readProviderPage<T>(read: () => Promise<T>): Promise<T> {
  try {
    return await read();
  } catch (error) {
    // Leave rate-limit handling to the caller so we honor provider backoff.
    const status =
      error && typeof error === "object" && "status" in error
        ? error.status
        : undefined;
    if (status === 403 || status === 429 || !isTransientProviderError(error))
      throw error;
    await setTimeout(250);
    return read();
  }
}
