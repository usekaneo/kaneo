import { createHash, randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import listUserApiKeys from "../../apps/api/src/admin/controllers/list-user-api-keys";
import { auth } from "../../apps/api/src/auth";
import db, { getDatabase, schema } from "../../apps/api/src/database";
import { createApp } from "../../apps/api/src/index";
import { signUpWithSession } from "./helpers/auth-session";
import { resetTestDatabase } from "./helpers/database";
import { readErrorBody } from "./helpers/error-body";
import { createWorkspaceMember } from "./helpers/fixtures";

const LIMIT = 3;
const WINDOW = 60_000;

beforeEach(resetTestDatabase);

async function seedKey(
  overrides: Partial<typeof schema.apikeyTable.$inferInsert> = {},
) {
  const { user, workspace } = await createWorkspaceMember();
  const key = `rate-limit-test-${user.id}`.padEnd(64, "x");
  const [row] = await db
    .insert(schema.apikeyTable)
    .values({
      referenceId: user.id,
      userId: user.id,
      key: createHash("sha256").update(key).digest("base64url"),
      createdAt: new Date(),
      updatedAt: new Date(),
      rateLimitEnabled: true,
      rateLimitMax: LIMIT,
      rateLimitTimeWindow: WINDOW,
      ...overrides,
    })
    .returning();
  return { key, row, workspace };
}

async function fillWindow(id: string, lastRequest: Date) {
  await db
    .update(schema.apikeyTable)
    .set({ requestCount: LIMIT, lastRequest })
    .where(eq(schema.apikeyTable.id, id));
}

async function savedKey(id: string) {
  const [row] = await db
    .select()
    .from(schema.apikeyTable)
    .where(eq(schema.apikeyTable.id, id));
  return row;
}

function limitHeaders(response: Response) {
  return {
    limit: response.headers.get("x-ratelimit-limit"),
    remaining: response.headers.get("x-ratelimit-remaining"),
    reset: response.headers.get("x-ratelimit-reset"),
    retryAfter: response.headers.get("retry-after"),
  };
}

const rateLimited = { message: "Rate limit exceeded", code: "RATE_LIMITED" };
const usageExceeded = {
  message: "API key usage limit exceeded",
  code: "RATE_LIMITED",
};

function epochSeconds(date: Date) {
  return String(Math.ceil(date.getTime() / 1000));
}

describe("API key rate limits", () => {
  it.each(["http", "provider"])(
    "retries a lost final slot at the fixed boundary without changing management reads via %s",
    async (path) => {
      const now = Date.now();
      const start = new Date(now - WINDOW + 1000);
      const { key, row } = await seedKey({
        rateLimitWindowStart: start,
        lastRequest: new Date(now - 5_000),
        requestCount: LIMIT - 1,
      });
      const { app } = createApp();
      const { adapter } = await auth.$context;
      const increment = adapter.incrementOne.bind(adapter);
      const managementRead = () =>
        adapter.findOne<{ lastRequest: Date }>({
          model: "apikey",
          where: [{ field: "id", value: row.id }],
        });
      const race = vi
        .spyOn(adapter, "incrementOne")
        .mockImplementationOnce(async (data) => {
          // Another replica takes the last slot while the guarded update waits.
          await fillWindow(row.id, new Date(now));
          const missed = await increment(data);
          vi.setSystemTime(start.getTime() + WINDOW);
          return missed;
        });
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(now);
      try {
        expect((await managementRead())?.lastRequest).toEqual(row.lastRequest);
        const headers = new Headers({ "x-api-key": key });
        const response =
          path === "http"
            ? await app.request("/api/auth/get-session", { headers })
            : await auth.api.getSession({ headers, asResponse: true });
        expect(race).toHaveBeenCalled();
        expect(response.status).toBe(200);
        if (path === "http")
          expect(limitHeaders(response)).toMatchObject({
            remaining: "2",
            reset: epochSeconds(new Date(start.getTime() + 2 * WINDOW)),
          });
        const boundary = new Date(start.getTime() + WINDOW);
        expect(await savedKey(row.id)).toMatchObject({
          requestCount: 1,
          lastRequest: boundary,
          rateLimitWindowStart: boundary,
        });
        expect((await managementRead())?.lastRequest).toEqual(boundary);
      } finally {
        race.mockRestore();
        vi.useRealTimers();
      }
    },
  );

  it.each([0, 1])(
    "retries if an old replica records a use after lookup (previous count %s)",
    async (count) => {
      const now = Date.now();
      const lastUse = new Date(now - 5_000);
      const { key, row } = await seedKey({
        requestCount: count,
        lastRequest: count ? new Date(now - 20_000) : null,
        rateLimitWindowStart: null,
      });
      const { adapter } = await auth.$context;
      const increment = adapter.incrementOne.bind(adapter);
      const race = vi
        .spyOn(adapter, "incrementOne")
        .mockImplementationOnce(async (data) => {
          await db
            .update(schema.apikeyTable)
            .set({ requestCount: count + 1, lastRequest: lastUse })
            .where(eq(schema.apikeyTable.id, row.id));
          return increment(data);
        });
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(now);
      try {
        const verified = await auth.api.verifyApiKey({ body: { key } });
        expect(verified.valid).toBe(true);
        expect(race).toHaveBeenCalledTimes(2);
        expect(await savedKey(row.id)).toMatchObject({
          requestCount: count + 2,
          lastRequest: new Date(now),
          rateLimitWindowStart: lastUse,
        });
      } finally {
        race.mockRestore();
        vi.useRealTimers();
      }
    },
  );

  it.each([null, 8])(
    "keeps a legacy window and its spent slots during a rolling upgrade (quota %s)",
    async (remaining) => {
      const now = Date.now();
      const start = new Date(now - 30_000);
      const { key, row } = await seedKey({
        lastRequest: start,
        rateLimitWindowStart: null,
        requestCount: 1,
        remaining,
      });
      const { app } = createApp();
      const request = (path: string) =>
        app.request(path, { headers: { "x-api-key": key } });
      const reset = epochSeconds(new Date(start.getTime() + WINDOW));
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(now);
      try {
        const native = await request("/api/auth/get-session");
        expect(native.status).toBe(200);
        expect(limitHeaders(native)).toMatchObject({ remaining: "1", reset });
        expect(await savedKey(row.id)).toMatchObject({
          requestCount: 2,
          lastRequest: new Date(now),
          rateLimitWindowStart: start,
        });
        vi.setSystemTime(now + 10_000);
        const regular = await request("/api/user/me");
        expect(regular.status).toBe(200);
        expect(limitHeaders(regular)).toMatchObject({ remaining: "0", reset });
        expect((await request("/api/auth/organization/list")).status).toBe(429);
        expect(
          (await listUserApiKeys(row.referenceId)).apiKeys[0]?.lastUsedAt,
        ).toBe(new Date(now + 10_000).toISOString());
        vi.setSystemTime(start.getTime() + WINDOW);
        expect((await request("/api/auth/get-session")).status).toBe(200);
        expect(await savedKey(row.id)).toMatchObject({
          requestCount: 1,
          remaining: remaining === null ? null : remaining - 3,
        });
      } finally {
        vi.useRealTimers();
      }
    },
  );

  it("limits simultaneous native and regular requests when the window rolls over", async () => {
    const now = new Date();
    const { key, row } = await seedKey({
      rateLimitWindowStart: new Date(now.getTime() - WINDOW),
      lastRequest: new Date(now.getTime() - 1_000),
      requestCount: LIMIT,
    });
    const { app } = createApp();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(now);
    try {
      const responses = await Promise.all(
        Array.from({ length: LIMIT * 2 }, (_, index) =>
          app.request(index % 2 ? "/api/auth/get-session" : "/api/user/me", {
            headers: { "x-api-key": key },
          }),
        ),
      );
      expect(responses.filter((response) => response.ok)).toHaveLength(LIMIT);
      expect(
        responses.filter((response) => response.status === 429),
      ).toHaveLength(LIMIT);
      expect(await savedKey(row.id)).toMatchObject({
        requestCount: LIMIT,
        rateLimitWindowStart: now,
        lastRequest: now,
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it.each([
    ["/api/user/me", "/api/auth/get-session"],
    ["/api/auth/get-session", "/api/user/me"],
    ["/api/auth/organization/list", "/api/auth/get-session"],
  ])(
    "shares a fixed window between %s and %s while recording the latest use",
    async (firstPath, nextPath) => {
      const { key, row } = await seedKey({ remaining: 6 });
      const { app } = createApp();
      const start = Date.now();
      const request = (path: string, elapsed: number) => {
        vi.setSystemTime(start + elapsed);
        return app.request(path, { headers: { "x-api-key": key } });
      };
      vi.useFakeTimers({ toFake: ["Date"] });
      try {
        const first = await request(firstPath, 0);
        expect(first.status).toBe(200);
        const reset = epochSeconds(new Date(start + WINDOW));
        expect(limitHeaders(first).reset).toBe(reset);
        const second = await request(nextPath, 20_000);
        expect(second.status).toBe(200);
        expect(limitHeaders(second)).toMatchObject({ remaining: "1", reset });
        expect((await request(nextPath, 40_000)).status).toBe(200);
        const denied = await request(firstPath, WINDOW - 1000);
        expect(denied.status).toBe(429);
        expect(limitHeaders(denied)).toMatchObject({ reset, retryAfter: "1" });
        expect(await savedKey(row.id)).toMatchObject({
          requestCount: LIMIT,
          remaining: 3,
          lastRequest: new Date(start + 40_000),
          rateLimitWindowStart: new Date(start),
        });
        expect(
          (await listUserApiKeys(row.referenceId)).apiKeys[0]?.lastUsedAt,
        ).toBe(new Date(start + 40_000).toISOString());
        const renewed = await request(nextPath, WINDOW);
        expect(renewed.status).toBe(200);
        expect(limitHeaders(renewed)).toMatchObject({
          remaining: "2",
          reset: epochSeconds(new Date(start + 2 * WINDOW)),
        });
        expect((await savedKey(row.id)).remaining).toBe(2);
      } finally {
        vi.useRealTimers();
      }
    },
  );

  it("reports the window on every successful key request", async () => {
    const { key } = await seedKey();
    const { app } = createApp();

    const before = Date.now();
    const first = await app.request("/api/user/me", {
      headers: { "x-api-key": key },
    });
    const after = Date.now();

    expect(first.status).toBe(200);
    expect(first.headers.get("cache-control")).toBe("private");
    const headers = limitHeaders(first);
    expect(headers).toMatchObject({
      limit: String(LIMIT),
      remaining: String(LIMIT - 1),
      retryAfter: null,
    });
    expect(Number(headers.reset)).toBeGreaterThanOrEqual(
      Math.ceil((before + WINDOW) / 1000),
    );
    expect(Number(headers.reset)).toBeLessThanOrEqual(
      Math.ceil((after + WINDOW) / 1000),
    );

    const second = await app.request("/api/user/me", {
      headers: { Authorization: `Bearer ${key}` },
    });
    expect(second.status).toBe(200);
    expect(limitHeaders(second).remaining).toBe(String(LIMIT - 2));
  });

  it.each([
    ["x-api-key", (key: string) => ({ "x-api-key": key })],
    ["a Bearer key", (key: string) => ({ Authorization: `Bearer ${key}` })],
  ])("answers 429 with retry headers via %s", async (_, headersFor) => {
    const { key, row } = await seedKey();
    const lastRequest = new Date(Date.now() - 45_000);
    await fillWindow(row.id, lastRequest);
    const { app } = createApp();

    const response = await app.request("/api/user/me", {
      headers: headersFor(key),
    });

    expect(response.status).toBe(429);
    expect(await readErrorBody(response)).toEqual(rateLimited);
    const headers = limitHeaders(response);
    expect(headers).toMatchObject({
      limit: String(LIMIT),
      remaining: "0",
      reset: epochSeconds(new Date(lastRequest.getTime() + WINDOW)),
    });
    expect(Number(headers.retryAfter)).toBeGreaterThanOrEqual(14);
    expect(Number(headers.retryAfter)).toBeLessThanOrEqual(15);

    const saved = await savedKey(row.id);
    expect(saved.requestCount).toBe(LIMIT);
    expect(saved.lastRequest?.getTime()).toBe(lastRequest.getTime());
  });

  it("answers 429 on Better Auth routes", async () => {
    const { key, row } = await seedKey();
    const { app } = createApp();

    const allowed = await app.request("/api/auth/get-session", {
      headers: { "x-api-key": key },
    });
    expect(allowed.status).toBe(200);
    expect(await allowed.json()).toMatchObject({
      user: { id: row.referenceId },
    });
    expect(limitHeaders(allowed)).toMatchObject({
      limit: String(LIMIT),
      remaining: String(LIMIT - 1),
    });

    await fillWindow(row.id, new Date());

    const limited = await app.request("/api/auth/get-session", {
      headers: { "x-api-key": key },
    });
    expect(limited.status).toBe(429);
    expect(await readErrorBody(limited)).toEqual(rateLimited);
    expect(limitHeaders(limited)).toMatchObject({
      limit: String(LIMIT),
      remaining: "0",
    });
    expect(Number(limitHeaders(limited).retryAfter)).toBeGreaterThanOrEqual(59);

    const bearer = await app.request("/api/auth/organization/list", {
      headers: { Authorization: `Bearer ${key}` },
    });
    expect(bearer.status).toBe(429);
    expect(await readErrorBody(bearer)).toEqual(rateLimited);
    expect(limitHeaders(bearer).remaining).toBe("0");
    expect(limitHeaders(bearer).retryAfter).not.toBeNull();
  });

  it.each([
    ["x-api-key", (key: string) => ({ "x-api-key": key })],
    ["a Bearer key", (key: string) => ({ Authorization: `Bearer ${key}` })],
  ])(
    "answers 429 when quota expires between preflight and the native key boundary via %s",
    async (_, headersFor) => {
      const { key, row } = await seedKey({ remaining: 1 });
      const handler = auth.handler;
      vi.spyOn(auth, "handler").mockImplementationOnce(async (request) => {
        await db
          .update(schema.apikeyTable)
          .set({ remaining: 0 })
          .where(eq(schema.apikeyTable.id, row.id));
        return handler(request);
      });
      const { app } = createApp();
      const response = await app.request("/api/auth/get-session", {
        headers: headersFor(key),
      });
      expect(response.status).toBe(429);
      expect(await readErrorBody(response)).toEqual(usageExceeded);
      expect(response.headers.get("retry-after")).toBeNull();
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect((await savedKey(row.id)).requestCount).toBe(0);
    },
  );

  it.each([
    [
      "x-api-key",
      "/api/auth/get-session",
      (key: string) => ({ "x-api-key": key }),
    ],
    [
      "a Bearer key",
      "/api/auth/organization/list",
      (key: string) => ({ Authorization: `Bearer ${key}` }),
    ],
  ])(
    "reports the window on an auth request that spends the last quota unit via %s",
    async (_, path, headersFor) => {
      const { key, row } = await seedKey({ remaining: 1 });
      const { app } = createApp();

      const response = await app.request(path, { headers: headersFor(key) });

      expect(response.status).toBe(200);
      expect(limitHeaders(response)).toMatchObject({
        limit: String(LIMIT),
        remaining: String(LIMIT - 1),
        retryAfter: null,
      });
      expect((await savedKey(row.id)).remaining).toBe(0);
    },
  );

  it.each([
    [
      "x-api-key",
      "/api/auth/get-session",
      (key: string) => ({ "x-api-key": key }),
    ],
    [
      "a Bearer key",
      "/api/auth/organization/list",
      (key: string) => ({ Authorization: `Bearer ${key}` }),
    ],
  ])(
    "adds retry headers when the window fills before Better Auth checks a key via %s",
    async (_, path, headersFor) => {
      const { key, row } = await seedKey();
      const handler = auth.handler;
      vi.spyOn(auth, "handler").mockImplementationOnce(async (request) => {
        await fillWindow(row.id, new Date());
        return handler(request);
      });
      const { app } = createApp();

      const response = await app.request(path, { headers: headersFor(key) });

      expect(response.status).toBe(429);
      const headers = limitHeaders(response);
      expect(headers).toMatchObject({ limit: String(LIMIT), remaining: "0" });
      expect(Number(headers.retryAfter)).toBeGreaterThanOrEqual(59);
      expect(Number(headers.retryAfter)).toBeLessThanOrEqual(60);
    },
  );

  it.each([
    [
      "x-api-key",
      "/api/auth/get-session",
      (key: string) => ({ "x-api-key": key }),
    ],
    [
      "a Bearer key",
      "/api/auth/organization/list",
      (key: string) => ({ Authorization: `Bearer ${key}` }),
    ],
  ])(
    "answers Better Auth's own 429 with its Retry-After and no key window via %s",
    async (_, path, headersFor) => {
      const { key, row } = await seedKey();
      vi.spyOn(auth, "handler").mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            message: "Too many requests. Please try again later.",
          }),
          { status: 429, headers: { "X-Retry-After": "42" } },
        ),
      );
      const { app } = createApp();

      const response = await app.request(path, { headers: headersFor(key) });

      expect(response.status).toBe(429);
      expect(limitHeaders(response)).toEqual({
        limit: null,
        remaining: null,
        reset: null,
        retryAfter: "42",
      });
      expect(await response.json()).toEqual({
        message: "Too many requests. Please try again later.",
        code: "RATE_LIMITED",
      });
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect((await savedKey(row.id)).requestCount).toBe(0);
    },
  );

  it("still answers when the rate limit headers cannot be read", async () => {
    const { key, row } = await seedKey();
    const handler = auth.handler;
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(auth, "handler").mockImplementationOnce(async (request) => {
      const response = await handler(request);
      vi.spyOn(getDatabase(), "select").mockImplementationOnce(() => {
        throw new Error("database unavailable");
      });
      return response;
    });
    const { app } = createApp();

    const response = await app.request("/api/auth/get-session", {
      headers: { "x-api-key": key },
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      user: { id: row.referenceId },
    });
    expect(limitHeaders(response).limit).toBeNull();
    expect(errors).toHaveBeenCalledWith(
      "Failed to read API key usage:",
      expect.any(Error),
    );
  });

  it("lets the key through again after a full window", async () => {
    const { key, row } = await seedKey();
    await fillWindow(row.id, new Date(Date.now() - WINDOW - 1_000));
    const { app } = createApp();

    const response = await app.request("/api/user/me", {
      headers: { "x-api-key": key },
    });

    expect(response.status).toBe(200);
    expect(limitHeaders(response).remaining).toBe(String(LIMIT - 1));
  });

  it.each([
    ["x-api-key", { "x-api-key": "not-a-real-key" }],
    ["Bearer", { Authorization: "Bearer not-a-real-key" }],
  ])("keeps answering 401 for an unknown key in %s", async (_, headers) => {
    const { app } = createApp();

    const response = await app.request("/api/user/me", { headers });

    expect(response.status).toBe(401);
    expect(await readErrorBody(response)).toEqual({
      message: "Unauthorized",
      code: "UNAUTHORIZED",
    });
    expect(limitHeaders(response)).toMatchObject({
      limit: null,
      retryAfter: null,
    });
  });

  it("sends no rate limit headers on session requests", async () => {
    const { app } = createApp();
    const { cookies } = await signUpWithSession(app, {
      email: `${randomUUID()}@example.com`,
      name: "Session User",
    });

    const response = await app.request("/api/user/me", {
      headers: { cookie: cookies },
    });

    expect(response.status).toBe(200);
    expect(limitHeaders(response)).toEqual({
      limit: null,
      remaining: null,
      reset: null,
      retryAfter: null,
    });
  });

  it("keeps the headers when the route itself fails", async () => {
    const { key, workspace } = await seedKey();
    const { app } = createApp();

    const missing = await app.request(
      `/api/workspace/${workspace.id}/members?projectId=${randomUUID()}`,
      { headers: { "x-api-key": key } },
    );
    expect(missing.status).toBe(404);
    expect(await readErrorBody(missing)).toEqual({
      message: "Project not found",
      code: "NOT_FOUND",
    });
    expect(limitHeaders(missing)).toMatchObject({
      limit: String(LIMIT),
      remaining: String(LIMIT - 1),
    });
    expect(missing.headers.get("cache-control")).toBe("private");

    const unknownRoute = await app.request("/api/no-such-route", {
      headers: { "x-api-key": key },
    });
    expect(unknownRoute.status).toBe(404);
    expect(limitHeaders(unknownRoute).remaining).toBe(String(LIMIT - 2));
    expect(unknownRoute.headers.get("cache-control")).toBe("private");
  });

  it("answers 429 when the usage quota is exhausted", async () => {
    const lastRefillAt = new Date(Date.now() - 600_000);
    const { key, row } = await seedKey({
      remaining: 0,
      refillAmount: 5,
      refillInterval: 3_600_000,
      lastRefillAt,
    });
    const { app } = createApp();

    const response = await app.request("/api/user/me", {
      headers: { "x-api-key": key },
    });

    expect(response.status).toBe(429);
    expect(await readErrorBody(response)).toEqual(usageExceeded);
    const retryAfter = Number(limitHeaders(response).retryAfter);
    expect(retryAfter).toBeGreaterThanOrEqual(2_999);
    expect(retryAfter).toBeLessThanOrEqual(3_000);
    expect(limitHeaders(response).limit).toBeNull();
    expect((await savedKey(row.id)).remaining).toBe(0);
  });

  it("answers 429 without Retry-After when the quota never refills", async () => {
    const { key } = await seedKey({ remaining: 0 });
    const { app } = createApp();

    for (const headers of [
      { "x-api-key": key },
      { Authorization: `Bearer ${key}` },
    ]) {
      const response = await app.request("/api/user/me", { headers });
      expect(response.status).toBe(429);
      expect(await readErrorBody(response)).toEqual(usageExceeded);
      expect(limitHeaders(response).retryAfter).toBeNull();
    }
  });
});
