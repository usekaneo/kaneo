import { beforeEach, describe, expect, it } from "vite-plus/test";
import { createApp } from "../../apps/api/src/index";
import { resetTestDatabase } from "./helpers/database";

type SessionResponse = { user: { image: string | null } } | null;

function applyCookies(existing: string, response: Response) {
  const jar = new Map<string, string>();

  for (const pair of existing.split("; ").filter(Boolean)) {
    const [name, ...value] = pair.split("=");
    if (name) jar.set(name, value.join("="));
  }

  for (const setCookie of response.headers.getSetCookie()) {
    const [pair] = setCookie.split(";");
    const [name, ...value] = (pair ?? "").split("=");
    if (!name) continue;
    if (value.join("=") === "") {
      jar.delete(name);
      continue;
    }
    jar.set(name, value.join("="));
  }

  return [...jar].map(([name, value]) => `${name}=${value}`).join("; ");
}

async function signUp(app: ReturnType<typeof createApp>["app"]) {
  const response = await app.request("/api/auth/sign-up/email", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      email: "avatar-session@example.com",
      password: "correct horse battery staple",
      name: "Avatar Session",
    }),
  });

  expect(response.status).toBe(200);
  const cookies = applyCookies("", response);
  expect(cookies).not.toBe("");

  return cookies;
}

describe("API integration: session freshness after profile updates", () => {
  beforeEach(resetTestDatabase);

  it("keeps an avatar change fresh across a cache bypass without issuing session-data cookies", async () => {
    const { app } = createApp();
    const cookies = await signUp(app);

    const update = await app.request("/api/auth/update-user", {
      method: "POST",
      headers: { "content-type": "application/json", cookie: cookies },
      body: JSON.stringify({ image: "/api/user/avatar/new-avatar-id" }),
    });
    expect(update.status).toBe(200);

    const current = (await (
      await app.request("/api/auth/get-session", {
        headers: { cookie: cookies },
      })
    ).json()) as SessionResponse;
    expect(current?.user.image).toBe("/api/user/avatar/new-avatar-id");

    const refreshed = await app.request(
      "/api/auth/get-session?disableCookieCache=true",
      {
        headers: { cookie: cookies },
      },
    );

    expect(await refreshed.json()).toMatchObject({
      user: { image: "/api/user/avatar/new-avatar-id" },
    });
    expect(
      refreshed.headers
        .getSetCookie()
        .some((cookie) => cookie.includes("session_data=")),
    ).toBe(false);

    const nextCookies = applyCookies(cookies, refreshed);
    const next = (await (
      await app.request("/api/auth/get-session", {
        headers: { cookie: nextCookies },
      })
    ).json()) as SessionResponse;

    expect(next?.user.image).toBe("/api/user/avatar/new-avatar-id");
  });
});
