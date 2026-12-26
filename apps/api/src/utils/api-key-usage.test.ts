import { describe, expect, it } from "vite-plus/test";
import { type ApiKeyUsageRow, evaluateApiKeyUsage } from "./api-key-usage";

const now = new Date("2026-01-01T00:00:00.000Z");
const at = (ms: number) => new Date(now.getTime() + ms);

function row(overrides: Partial<ApiKeyUsageRow> = {}): ApiKeyUsageRow {
  return {
    createdAt: at(-86_400_000),
    lastRefillAt: null,
    lastRequest: at(-10_000),
    rateLimitWindowStart: at(-10_000),
    rateLimitEnabled: true,
    rateLimitMax: 5,
    rateLimitTimeWindow: 60_000,
    refillAmount: null,
    refillInterval: null,
    remaining: null,
    requestCount: 2,
    ...overrides,
  };
}

describe("evaluateApiKeyUsage", () => {
  it("rolls the window over even if a request just succeeded", () => {
    expect(
      evaluateApiKeyUsage(
        row({
          lastRequest: at(-1),
          rateLimitWindowStart: at(-60_000),
          requestCount: 5,
        }),
        now,
        false,
      ),
    ).toMatchObject({
      status: "valid",
      requestCount: 0,
      rateLimit: { limit: 5, remaining: 5, resetAt: at(60_000) },
    });
  });

  it("allows steady traffic below the limit for multiple windows", () => {
    let state = row({
      lastRequest: null,
      rateLimitWindowStart: null,
      requestCount: 0,
      rateLimitTimeWindow: 3000,
    });
    for (let second = 0; second < 9; second++) {
      const lastRequest = at(second * 1000);
      const usage = evaluateApiKeyUsage(state, lastRequest, true);
      expect(usage).toMatchObject({
        status: "valid",
        requestCount: (second % 3) + 1,
        rateLimit: { resetAt: at((Math.floor(second / 3) + 1) * 3000) },
      });
      if (usage.status === "valid") state = { ...state, ...usage, lastRequest };
    }
  });

  it("keeps the window on an exhausted quota", () => {
    expect(evaluateApiKeyUsage(row({ remaining: 0 }), now, false)).toEqual({
      status: "usage_exceeded",
      retryAt: null,
      rateLimit: { limit: 5, remaining: 3, resetAt: at(50_000) },
    });
  });

  it("refills a due quota before spending from it", () => {
    expect(
      evaluateApiKeyUsage(
        row({
          remaining: 0,
          refillAmount: 10,
          refillInterval: 3_600_000,
          lastRefillAt: at(-3_600_000),
        }),
        now,
        true,
      ),
    ).toMatchObject({ status: "valid", remaining: 9, lastRefillAt: now });
  });
});
