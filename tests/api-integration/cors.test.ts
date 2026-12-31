import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { createApp } from "../../apps/api/src/index";

afterEach(() => vi.unstubAllEnvs());

async function originHeaderFor(requestOrigin: string) {
  const { app } = createApp();
  const response = await app.request("/api/health", {
    headers: { origin: requestOrigin },
  });
  return response.headers.get("access-control-allow-origin");
}

describe("API integration: CORS origin policy", () => {
  it("refuses unconfigured cross-origin requests in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("KANEO_CLIENT_URL", undefined);
    vi.stubEnv("CORS_ORIGINS", undefined);

    expect(await originHeaderFor("https://attacker.example")).toBeNull();
  });

  it("still reflects the origin in development", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("KANEO_CLIENT_URL", undefined);
    vi.stubEnv("CORS_ORIGINS", undefined);

    expect(await originHeaderFor("http://localhost:5173")).toBe(
      "http://localhost:5173",
    );
  });

  it("exposes health and rate limit headers only to the configured browser origin", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("KANEO_CLIENT_URL", "https://kaneo.example");
    vi.stubEnv("CORS_ORIGINS", undefined);

    const { app } = createApp();

    const response = await app.request("/api/health", {
      headers: { origin: "https://kaneo.example" },
    });

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ status: "ok" });
    expect(response.headers.get("access-control-allow-origin")).toBe(
      "https://kaneo.example",
    );
    expect(await originHeaderFor("https://attacker.example")).toBeNull();

    const exposed = response.headers
      .get("access-control-expose-headers")
      ?.split(",")
      .map((name) => name.trim().toLowerCase());
    expect(exposed).toEqual(
      expect.arrayContaining([
        "retry-after",
        "x-ratelimit-limit",
        "x-ratelimit-remaining",
        "x-ratelimit-reset",
      ]),
    );
  });

  it("honours a comma-separated CORS_ORIGINS allowlist", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("KANEO_CLIENT_URL", undefined);
    vi.stubEnv("CORS_ORIGINS", "https://a.example, https://b.example");

    expect(await originHeaderFor("https://b.example")).toBe(
      "https://b.example",
    );
    expect(await originHeaderFor("https://c.example")).toBeNull();
  });
});
