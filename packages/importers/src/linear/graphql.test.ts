import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { FetchLike } from "../types.js";
import {
  createLinearGraphQL,
  INVALID_API_KEY_MESSAGE,
  RATE_LIMITED_MESSAGE,
} from "./graphql.js";

const API_KEY = "lin_api_secret";

type Reply = {
  status?: number;
  body: unknown;
  headers?: Record<string, string>;
};

function scripted(...replies: Reply[]) {
  let requests = 0;
  const fetch: FetchLike = async () => {
    const reply = replies[Math.min(requests++, replies.length - 1)];
    if (!reply) throw new Error("no reply scripted");
    return new Response(JSON.stringify(reply.body), {
      status: reply.status ?? 200,
      headers: { "Content-Type": "application/json", ...reply.headers },
    });
  };
  return { fetch, count: () => requests };
}

const RATE_LIMITED = {
  errors: [
    {
      message: "Rate limit exceeded",
      extensions: { code: "RATELIMITED" },
    },
  ],
};

afterEach(() => {
  vi.useRealTimers();
});

describe("createLinearGraphQL", () => {
  it("surfaces the first GraphQL error message", async () => {
    const { fetch } = scripted({
      body: {
        data: null,
        errors: [{ message: "Field 'nope' is not defined" }],
      },
    });
    await expect(
      createLinearGraphQL({ apiKey: API_KEY, fetch })("query Q { nope }"),
    ).rejects.toThrow("Linear: Field 'nope' is not defined");
  });

  it("explains a rejected API key without leaking it", async () => {
    const graphqlAuth = scripted({
      status: 400,
      body: {
        errors: [
          {
            message: `Authentication failed for ${API_KEY}`,
            extensions: {
              code: "AUTHENTICATION_ERROR",
            },
          },
        ],
      },
    });
    const httpAuth = scripted({
      status: 401,
      body: { message: API_KEY },
    });

    for (const { fetch } of [graphqlAuth, httpAuth]) {
      const error = await createLinearGraphQL({ apiKey: API_KEY, fetch })(
        "query Q { viewer { id } }",
      ).catch((caught: unknown) => caught as Error);
      expect(error).toBeInstanceOf(Error);
      expect((error as Error).message).toBe(INVALID_API_KEY_MESSAGE);
      expect((error as Error).message).not.toContain(API_KEY);
    }
  });

  it("waits for the rate limit reset header and retries RATELIMITED responses", async () => {
    vi.useFakeTimers();
    const reset = Date.now() + 5_000;
    const { fetch, count } = scripted(
      {
        status: 400,
        body: RATE_LIMITED,
        headers: {
          "X-RateLimit-Requests-Reset": String(reset),
          "X-RateLimit-Complexity-Reset": String(Date.now() + 1_000),
        },
      },
      { body: { data: { ok: true } } },
    );

    const pending = createLinearGraphQL({ apiKey: API_KEY, fetch })<{
      ok: boolean;
    }>("query Q { ok }");

    await vi.advanceTimersByTimeAsync(4_900);
    expect(count()).toBe(1);

    await vi.advanceTimersByTimeAsync(200);
    expect(count()).toBe(2);
    await expect(pending).resolves.toEqual({ ok: true });
  });

  it("backs off without headers and gives up with a clear message", async () => {
    vi.useFakeTimers();
    const { fetch, count } = scripted({ status: 400, body: RATE_LIMITED });

    const pending = createLinearGraphQL({ apiKey: API_KEY, fetch })(
      "query Q { ok }",
    ).catch((caught: unknown) => caught as Error);

    await vi.advanceTimersByTimeAsync(999);
    expect(count()).toBe(1);
    await vi.advanceTimersByTimeAsync(60_000);

    const error = await pending;
    expect(count()).toBe(6);
    expect((error as Error).message).toBe(RATE_LIMITED_MESSAGE);
  });
});
