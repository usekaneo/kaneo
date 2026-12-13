import type { DBAdapter } from "better-auth/adapters";

export const apiKeyWindowSchema = {
  id: "api-key-rate-window",
  schema: {
    apikey: {
      fields: {
        rateLimitWindowStart: {
          type: "date",
          required: false,
          input: false,
          returned: false,
        },
      },
    },
  },
} as const;

// Better Auth uses lastRequest both as the window start and as a usage timestamp.
// Only its validation reads need the anchor. Key listings keep the latest use.
function forRateLimit<T>(row: T): T {
  if (!row || typeof row !== "object" || !("rateLimitWindowStart" in row))
    return row;
  const start = row.rateLimitWindowStart;
  // The provider tests elapsed > window, but its SQL reset guard uses <=.
  // Project one millisecond earlier for that test only to include the boundary.
  return {
    ...row,
    lastRequest: start instanceof Date ? new Date(start.getTime() - 1) : start,
  };
}

export function apiKeyWindowOperations(
  adapter: DBAdapter,
  keyUsageAdapter: DBAdapter,
) {
  return {
    async findOne<T>(data: Parameters<DBAdapter["findOne"]>[0]) {
      return data.model === "apikey" &&
        data.where.some(({ field }) => field === "key")
        ? forRateLimit(await keyUsageAdapter.findOne<T>(data))
        : adapter.findOne<T>(data);
    },
    async incrementOne<T>(data: Parameters<DBAdapter["incrementOne"]>[0]) {
      if (data.model !== "apikey") return adapter.incrementOne<T>(data);
      if (!(data.set?.lastRequest instanceof Date)) {
        // Quota consumption returns the row used for the subsequent rate check.
        return forRateLimit(await keyUsageAdapter.incrementOne<T>(data));
      }
      return keyUsageAdapter.incrementOne<T>({
        ...data,
        where: data.where.map((guard) =>
          guard.field === "lastRequest"
            ? { ...guard, field: "rateLimitWindowStart" }
            : guard,
        ),
        set:
          data.set.requestCount === 1
            ? { ...data.set, rateLimitWindowStart: data.set.lastRequest }
            : data.set,
      });
    },
  };
}
