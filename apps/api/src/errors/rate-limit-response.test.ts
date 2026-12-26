import { describe, expect, it } from "vite-plus/test";
import { withJsonRateLimit } from "./rate-limit-response";

describe("withJsonRateLimit", () => {
  it("uses a plain text body as the message", async () => {
    const response = await withJsonRateLimit(
      new Response("Slow down", { status: 429 }),
    );

    expect(response.status).toBe(429);
    expect(response.headers.get("content-type")).toContain("application/json");
    expect(await response.json()).toEqual({
      message: "Slow down",
      code: "RATE_LIMITED",
    });
  });

  it("falls back to a default message for an empty 429", async () => {
    const response = await withJsonRateLimit(
      new Response(null, { status: 429 }),
    );

    expect(await response.json()).toEqual({
      message: "Too many requests",
      code: "RATE_LIMITED",
    });
  });
});
