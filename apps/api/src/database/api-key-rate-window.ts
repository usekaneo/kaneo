import {
  type AuthEndpointContext,
  tryGetCurrentAuthEndpointContext,
} from "@better-auth/core/context";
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

// Better Auth retries a failed guarded write by ID. Scope those reads to the
// credential being checked so parallel management requests see real usage.
type Validation = {
  id: string;
  legacyStart?: Date | null;
  retry?: boolean;
};
const validations = new WeakMap<AuthEndpointContext, Validation>();

function validationFor(where: Parameters<DBAdapter["findOne"]>[0]["where"]) {
  const context = tryGetCurrentAuthEndpointContext();
  const validation = context && validations.get(context);
  return validation &&
    where.some(({ field, value }) => field === "id" && value === validation.id)
    ? validation
    : undefined;
}

// Better Auth uses lastRequest both as the window start and as a usage timestamp.
// Only its validation reads need the anchor. Key listings keep the latest use.
function forRateLimit<T>(row: T): T {
  if (
    !row ||
    typeof row !== "object" ||
    !("rateLimitWindowStart" in row) ||
    !("lastRequest" in row)
  )
    return row;
  const start = row.rateLimitWindowStart ?? row.lastRequest;
  const context = tryGetCurrentAuthEndpointContext();
  if (context && "id" in row && typeof row.id === "string") {
    validations.set(context, {
      id: row.id,
      legacyStart:
        row.rateLimitWindowStart === null
          ? row.lastRequest instanceof Date
            ? row.lastRequest
            : null
          : undefined,
    });
  }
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
        (data.where.some(({ field }) => field === "key") ||
          validationFor(data.where)?.retry)
        ? forRateLimit(await keyUsageAdapter.findOne<T>(data))
        : adapter.findOne<T>(data);
    },
    async incrementOne<T>(data: Parameters<DBAdapter["incrementOne"]>[0]) {
      if (data.model !== "apikey") return adapter.incrementOne<T>(data);
      if (!(data.set?.lastRequest instanceof Date)) {
        // Quota consumption returns the row used for the subsequent rate check.
        return forRateLimit(await keyUsageAdapter.incrementOne<T>(data));
      }
      const validation = validationFor(data.where);
      const legacyStart = validation?.legacyStart;
      const reset = data.set.requestCount === 1;
      // Old replicas write lastRequest without setting the new column.
      // Claim the observed legacy window and spend this slot atomically.
      // If either timestamp changed, Better Auth must reload before retrying.
      const where =
        legacyStart === undefined
          ? data.where.map((guard) =>
              guard.field === "lastRequest"
                ? { ...guard, field: "rateLimitWindowStart" }
                : guard,
            )
          : [...data.where, { field: "rateLimitWindowStart", value: null }];
      if (legacyStart) where.push({ field: "lastRequest", value: legacyStart });
      const start = reset ? data.set.lastRequest : legacyStart;
      const updated = await keyUsageAdapter.incrementOne<T>({
        ...data,
        where,
        set: start ? { ...data.set, rateLimitWindowStart: start } : data.set,
      });
      if (validation) validation.retry = !updated;
      return updated;
    },
  };
}
