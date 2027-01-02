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

// Better Auth reloads by ID before every usage claim, including retries.
// Scope those reads to the key being validated so management sees real usage.
type Validation = {
  id: string;
  legacyStart?: Date | null;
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
  // The provider tests elapsed > window. Include the exact reset millisecond
  // here and in the matching database guards below.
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
          validationFor(data.where))
        ? forRateLimit(await keyUsageAdapter.findOne<T>(data))
        : adapter.findOne<T>(data);
    },
    async incrementOne<T>(data: Parameters<DBAdapter["incrementOne"]>[0]) {
      const validation = data.model === "apikey" && validationFor(data.where);
      if (!validation) return adapter.incrementOne<T>(data);
      const context = tryGetCurrentAuthEndpointContext();
      const updated = data.where.some(({ field }) => field === "lastRequest")
        ? await keyUsageAdapter.incrementOne<T>(
            withWindowGuards(data, validation),
          )
        : await adapter.incrementOne<T>(data);
      if (context && updated) validations.delete(context);
      return updated;
    },
  };
}

function withWindowGuards(
  data: Parameters<DBAdapter["incrementOne"]>[0],
  { legacyStart }: Validation,
) {
  const where: typeof data.where = data.where.map((guard) => {
    if (guard.field !== "lastRequest") return guard;
    const field =
      legacyStart === undefined ? "rateLimitWindowStart" : "lastRequest";
    if (guard.operator === "lt") return { ...guard, field, operator: "lte" };
    if (guard.operator === "gte") return { ...guard, field, operator: "gt" };
    return { ...guard, field };
  });
  // Old replicas write lastRequest without setting the new column.
  // Claim the observed legacy window and spend this slot atomically.
  // If either timestamp changed, Better Auth must reload before retrying.
  if (legacyStart !== undefined)
    where.push({ field: "rateLimitWindowStart", value: null });
  if (legacyStart) where.push({ field: "lastRequest", value: legacyStart });
  const start =
    data.set?.requestCount === 1 ? data.set.lastRequest : legacyStart;
  return {
    ...data,
    where,
    set: start ? { ...data.set, rateLimitWindowStart: start } : data.set,
  };
}
