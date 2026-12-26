import { describe, expect, it } from "vite-plus/test";
import { apiKeyResponseHeaders } from "./rate-limit-headers";

const now = new Date("2026-01-01T00:00:00.000Z");
const at = (ms: number) => new Date(now.getTime() + ms);

describe("apiKeyResponseHeaders", () => {
  const window = { limit: 5, remaining: 2, resetAt: at(30_000) };
  const valid = { status: "valid" as const, rateLimit: window };
  const exhausted = {
    status: "rate_limited" as const,
    limit: 5,
    resetAt: at(-5_000),
  };
  const ok = new Response("ok");
  const tooMany = new Response("slow down", { status: 429 });

  it("reports an empty window when the request filled it", async () => {
    expect(await apiKeyResponseHeaders(exhausted, ok, now)).toEqual({
      "X-RateLimit-Limit": "5",
      "X-RateLimit-Remaining": "0",
      "X-RateLimit-Reset": String(exhausted.resetAt.getTime() / 1000),
    });
  });

  it("clamps an elapsed key wait to one second and preserves an existing Retry-After", async () => {
    expect(
      await apiKeyResponseHeaders(exhausted, tooMany.clone(), now),
    ).toMatchObject({
      "Retry-After": "1",
      "X-RateLimit-Remaining": "0",
    });
    const answered = new Response(null, {
      status: 429,
      headers: { "Retry-After": "7" },
    });
    expect(
      await apiKeyResponseHeaders(exhausted, answered, now),
    ).not.toHaveProperty("Retry-After");
  });

  it("treats an IP limit as Better Auth's even when the key is also exhausted", async () => {
    const ipLimited = new Response(null, {
      status: 429,
      headers: { "X-Retry-After": "0" },
    });
    expect(await apiKeyResponseHeaders(exhausted, ipLimited, now)).toEqual({
      "Retry-After": "1",
    });
  });

  it("computes Retry-After from the body of a 429 the key did not cause", async () => {
    const limited = new Response(
      JSON.stringify({ code: "RATE_LIMITED", details: { tryAgainIn: 2_500 } }),
      { status: 429 },
    );
    expect(await apiKeyResponseHeaders(valid, limited, now)).toEqual({
      "Retry-After": "3",
    });
    expect(await limited.json()).toMatchObject({ code: "RATE_LIMITED" });
  });

  it("adds nothing to a 429 the key did not cause without a known wait", async () => {
    expect(await apiKeyResponseHeaders(valid, tooMany.clone(), now)).toEqual(
      {},
    );
    const answered = new Response(null, {
      status: 429,
      headers: { "Retry-After": "7", "X-Retry-After": "9" },
    });
    expect(await apiKeyResponseHeaders(valid, answered, now)).toEqual({});
  });
});
