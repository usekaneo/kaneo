import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";
import { KaneoClient } from "./kaneo.js";

function limited(
  retryAfter?: string,
  extraHeaders?: Record<string, string>,
  message = "Rate limit exceeded",
): Response {
  return new Response(JSON.stringify({ message, code: "RATE_LIMITED" }), {
    status: 429,
    headers: {
      ...(retryAfter ? { "Retry-After": retryAfter } : {}),
      ...extraHeaders,
    },
  });
}

function ok(body: unknown): Response {
  return new Response(JSON.stringify(body), { status: 200 });
}

describe("KaneoClient rate limiting", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  it("waits for Retry-After, reports the wait, and retries", async () => {
    fetchMock
      .mockResolvedValueOnce(limited("30"))
      .mockResolvedValueOnce(ok([]));
    const onRateLimit = vi.fn();
    const client = new KaneoClient({
      baseUrl: "https://kaneo.test",
      apiKey: "key",
      onRateLimit,
    });

    const result = client.listWorkspaces();
    await vi.advanceTimersByTimeAsync(29_999);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);

    await expect(result).resolves.toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(onRateLimit).toHaveBeenCalledWith(30_000, "rate");
  });

  it.each([0, 8192])(
    "cancels a stalled 429 body after %i bytes without delaying a short retry",
    async (length) => {
      const cancel = vi.fn();
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          if (length) controller.enqueue(new Uint8Array(length));
        },
        cancel,
      });
      fetchMock
        .mockResolvedValueOnce(
          new Response(body, {
            status: 429,
            headers: { "Retry-After": "1", "X-RateLimit-Remaining": "0" },
          }),
        )
        .mockResolvedValueOnce(ok([]));
      const onRateLimit = vi.fn();
      const client = new KaneoClient({
        baseUrl: "https://kaneo.test",
        apiKey: "key",
        onRateLimit,
      });
      const result = client.listWorkspaces();
      await vi.advanceTimersByTimeAsync(999);
      expect(cancel).toHaveBeenCalledOnce();
      expect(fetchMock).toHaveBeenCalledOnce();
      await vi.advanceTimersByTimeAsync(1);
      expect(fetchMock).toHaveBeenCalledTimes(2);
      await expect(result).resolves.toEqual([]);
      expect(onRateLimit).toHaveBeenCalledWith(1000, "rate");
    },
  );

  it("fails fast when Retry-After is a long usage quota", async () => {
    fetchMock.mockResolvedValueOnce(
      limited(String(6 * 3600), undefined, "API key usage limit exceeded"),
    );
    const client = new KaneoClient({
      baseUrl: "https://kaneo.test",
      apiKey: "key",
    });

    await expect(client.listWorkspaces()).rejects.toThrow(
      /usage limit reached.*retry in about 6 h/,
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("reports a max-wait refusal instead of an exhausted quota for long rate-limit windows", async () => {
    fetchMock.mockResolvedValueOnce(
      limited("301", {
        "X-RateLimit-Limit": "10",
        "X-RateLimit-Remaining": "0",
        "X-RateLimit-Reset": String(Math.ceil(Date.now() / 1000) + 301),
      }),
    );
    const onRateLimit = vi.fn();
    const client = new KaneoClient({
      baseUrl: "https://kaneo.test",
      apiKey: "key",
      onRateLimit,
    });

    const err = await client.listWorkspaces().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).toMatch(
      /rate limited \(HTTP 429\) for about 6 min, which exceeds the 5 min max wait/,
    );
    expect((err as Error).message).not.toMatch(/usage limit reached/);
    expect(onRateLimit).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("recognizes explicit quota exhaustion even with rate-window headers", async () => {
    fetchMock.mockResolvedValueOnce(
      limited(
        "3600",
        { "X-RateLimit-Limit": "50", "X-RateLimit-Remaining": "4" },
        "API key usage limit exceeded",
      ),
    );
    const client = new KaneoClient({
      baseUrl: "https://kaneo.test",
      apiKey: "key",
    });
    await expect(client.listWorkspaces()).rejects.toThrow(
      /usage limit reached.*60 min/,
    );
  });

  it("reports a permanent quota without suggesting a retry", async () => {
    fetchMock.mockResolvedValueOnce(
      limited(
        undefined,
        { "X-RateLimit-Remaining": "4" },
        "API key usage limit exceeded",
      ),
    );
    const client = new KaneoClient({
      baseUrl: "https://kaneo.test",
      apiKey: "key",
    });

    const error = await client
      .listWorkspaces()
      .catch((cause: unknown) => cause);
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toMatch(
      /usage limit reached.*raise the key's limits/,
    );
    expect((error as Error).message).not.toMatch(/retry|later|throttled|wait/i);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("identifies short quota refills through the final retry", async () => {
    fetchMock.mockImplementation(
      async () =>
        new Response("API key usage limit exceeded", {
          status: 429,
          headers: { "Retry-After": "2", "X-RateLimit-Limit": "10" },
        }),
    );
    const onRateLimit = vi.fn();
    const client = new KaneoClient({
      baseUrl: "https://kaneo.test",
      apiKey: "key",
      onRateLimit,
    });
    const assertion = expect(client.listWorkspaces()).rejects.toThrow(
      /usage limit reached.*retry in about 2s/,
    );
    await Promise.all([assertion, vi.advanceTimersByTimeAsync(6000)]);
    expect(onRateLimit).toHaveBeenCalledTimes(3);
    expect(onRateLimit).toHaveBeenCalledWith(2000, "quota");
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it("explains the wait even on the last allowed retry", async () => {
    fetchMock
      .mockResolvedValueOnce(limited("1"))
      .mockResolvedValueOnce(limited("1"))
      .mockResolvedValueOnce(limited("1"))
      .mockResolvedValueOnce(limited("3600", { "X-RateLimit-Remaining": "0" }));
    const client = new KaneoClient({
      baseUrl: "https://kaneo.test",
      apiKey: "key",
    });
    const assertion = expect(client.listWorkspaces()).rejects.toThrow(
      /rate limited.*60 min.*5 min max wait/,
    );
    await vi.advanceTimersByTimeAsync(3000);
    await assertion;
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it("keeps the window headers as a fallback for non-JSON responses", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response("Slow down", {
        status: 429,
        headers: { "Retry-After": "301", "X-RateLimit-Limit": "10" },
      }),
    );
    const client = new KaneoClient({
      baseUrl: "https://kaneo.test",
      apiKey: "key",
    });
    await expect(client.listWorkspaces()).rejects.toThrow(
      /rate limited.*6 min/,
    );
  });

  it("fails when a 429 has no Retry-After", async () => {
    fetchMock.mockResolvedValueOnce(limited());
    const client = new KaneoClient({
      baseUrl: "https://kaneo.test",
      apiKey: "key",
    });

    await expect(client.listWorkspaces()).rejects.toThrow(
      /rate limited \(HTTP 429\)/,
    );
  });

  it("gives up after repeated 429s", async () => {
    fetchMock.mockImplementation(async () => limited("1"));
    const client = new KaneoClient({
      baseUrl: "https://kaneo.test",
      apiKey: "key",
    });

    const result = client.listWorkspaces();
    const assertion = expect(result).rejects.toThrow(/rate limited/);
    await vi.advanceTimersByTimeAsync(10_000);
    await assertion;
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it("keeps 401 meaning a bad key", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response("Unauthorized", { status: 401 }),
    );
    const client = new KaneoClient({
      baseUrl: "https://kaneo.test",
      apiKey: "key",
    });

    await expect(client.listWorkspaces()).rejects.toThrow(
      /check your Kaneo API key/,
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
