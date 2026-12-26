import { describe, expect, it, vi } from "vite-plus/test";
import type { FetchLike } from "../types.js";
import { PlankaClient } from "./client.js";

const BASE = "https://planka.example.com";

it("prefers the token over an API key on a self-hosted instance", async () => {
  const fetch = vi.fn<FetchLike>(async () => Response.json({ items: [] }));
  const client = new PlankaClient({
    baseUrl: "http://localhost:3000//",
    token: "jwt-token",
    apiKey: "secret-key",
    fetch,
  });
  await client.listProjects();
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(fetch.mock.calls[0]?.[0]).toBe("http://localhost:3000/api/projects");
  const headers = new Headers(fetch.mock.calls[0]?.[1]?.headers);
  expect(headers.get("authorization")).toBe("Bearer jwt-token");
  expect(headers.has("x-api-key")).toBe(false);
});

describe("isAuthenticated", () => {
  it("is true with either credential and false with neither", () => {
    expect(new PlankaClient({ baseUrl: BASE }).isAuthenticated).toBe(false);
    expect(
      new PlankaClient({ baseUrl: BASE, token: "t" }).isAuthenticated,
    ).toBe(true);
    expect(
      new PlankaClient({ baseUrl: BASE, apiKey: "k" }).isAuthenticated,
    ).toBe(true);
  });
});

describe("login", () => {
  it.each([
    [403, { step: "accept-terms" }, /accept.*terms/i],
    [403, { step: "verify-totp" }, /two-factor.*API key/i],
    [200, {}, /did not return an access token/i],
  ] as const)(
    "explains a login response without a token (%#)",
    async (status, body, message) => {
      const client = new PlankaClient({
        baseUrl: BASE,
        fetch: async () => Response.json(body, { status }),
      });
      await expect(client.login("sam", "pw")).rejects.toThrow(message);
    },
  );

  it("reports a rejected password without echoing it", async () => {
    const client = new PlankaClient({
      baseUrl: BASE,
      fetch: async () => Response.json({ message: "hunter2" }, { status: 401 }),
    });
    const error = client.login("sam", "hunter2");
    await expect(error).rejects.toThrow(/HTTP 401/);
    await expect(error).rejects.not.toThrow("hunter2");
  });
});
