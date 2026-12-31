import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { auth } from "../../apps/api/src/auth";
import db, { schema } from "../../apps/api/src/database";
import { createApp } from "../../apps/api/src/index";
import { signUpWithSession } from "./helpers/auth-session";
import { resetTestDatabase } from "./helpers/database";
import { createWorkspaceMember } from "./helpers/fixtures";

const origin = "http://localhost:5173";

async function createSignedInWorkspace(
  app: ReturnType<typeof createApp>["app"],
) {
  const { cookies, userId } = await signUpWithSession(app, {
    email: `device-${randomUUID()}@example.com`,
    name: "Device flow user",
  });
  const workspaceId = `ws-${randomUUID()}`;
  await db.insert(schema.workspaceTable).values({
    id: workspaceId,
    name: "Device test workspace",
    slug: `slug-${randomUUID()}`,
    createdAt: new Date(),
  });
  await db.insert(schema.workspaceUserTable).values({
    workspaceId,
    userId,
    role: "owner",
    joinedAt: new Date(),
  });
  return { cookies, workspaceId };
}

describe("API integration: device authorization (RFC 8628)", () => {
  beforeEach(resetTestDatabase);

  it("rejects disallowed client_id", async () => {
    const { app } = createApp();
    const response = await app.request("/api/auth/device/code", {
      method: "POST",
      headers: { "content-type": "application/json", origin },
      body: JSON.stringify({ client_id: "unknown-client" }),
    });
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: "invalid_client" });
  });

  it("keeps the code pending until approval, then grants Bearer access", async () => {
    const { app } = createApp();
    const { cookies, workspaceId } = await createSignedInWorkspace(app);
    const headers = { "content-type": "application/json", origin };
    const code = await app.request("/api/auth/device/code", {
      method: "POST",
      headers,
      body: JSON.stringify({ client_id: "kaneo-cli" }),
    });
    expect(code.status).toBe(200);
    const payload = (await code.json()) as {
      device_code: string;
      user_code: string;
      interval: number;
    };
    expect(payload).toMatchObject({
      device_code: expect.any(String),
      user_code: expect.any(String),
      verification_uri: expect.any(String),
      interval: expect.any(Number),
      expires_in: expect.any(Number),
    });
    const poll = () =>
      app.request("/api/auth/device/token", {
        method: "POST",
        headers,
        body: JSON.stringify({
          grant_type: "urn:ietf:params:oauth:grant-type:device_code",
          device_code: payload.device_code,
          client_id: "kaneo-cli",
        }),
      });
    const pending = await poll();
    expect(pending.status).toBe(400);
    expect(await pending.json()).toMatchObject({
      error: "authorization_pending",
    });

    const claim = await app.request(
      `/api/auth/device?user_code=${encodeURIComponent(payload.user_code)}`,
      { headers: { origin, cookie: cookies } },
    );
    expect(claim.status).toBe(200);
    const approve = await app.request("/api/auth/device/approve", {
      method: "POST",
      headers: { ...headers, cookie: cookies },
      body: JSON.stringify({ userCode: payload.user_code }),
    });
    expect(approve.status).toBe(200);

    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(Date.now() + payload.interval * 1000 + 50);
      const token = await poll();
      expect(token.status).toBe(200);
      const { access_token } = (await token.json()) as { access_token: string };
      expect(access_token).toBeTruthy();
      const bearer = { authorization: `Bearer ${access_token}` };
      const organizations = await app.request("/api/auth/organization/list", {
        headers: bearer,
      });
      expect(organizations.status).toBe(200);
      expect(await organizations.json()).toContainEqual(
        expect.objectContaining({ id: workspaceId }),
      );
      const projects = await app.request(
        `/api/project?workspaceId=${workspaceId}`,
        {
          headers: bearer,
        },
      );
      expect(projects.status).toBe(200);
      expect(await projects.json()).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("also accepts a prefixed API key as Bearer", async () => {
    const { user, workspace } = await createWorkspaceMember();
    const { key } = await auth.api.createApiKey({
      body: { userId: user.id, name: "Device test", prefix: "kaneo_" },
    });
    const { app } = createApp();
    const response = await app.request(
      `/api/project?workspaceId=${workspace.id}`,
      {
        headers: { authorization: `Bearer ${key}` },
      },
    );
    expect(response.status).toBe(200);
  });

  it("rejects an invalid Bearer token even when a valid session cookie is present", async () => {
    const { app } = createApp();
    const { cookies, workspaceId } = await createSignedInWorkspace(app);
    const path = `/api/project?workspaceId=${workspaceId}`;
    const headers = { cookie: cookies, origin };
    expect((await app.request(path, { headers })).status).toBe(200);
    const response = await app.request(path, {
      headers: {
        ...headers,
        authorization: "Bearer definitely-not-a-real-token",
      },
    });
    expect(response.status).toBe(401);

    const lowercase = await app.request(path, {
      headers: {
        ...headers,
        authorization: "bearer definitely-not-a-real-token",
      },
    });
    expect(lowercase.status).toBe(401);
  });
});
