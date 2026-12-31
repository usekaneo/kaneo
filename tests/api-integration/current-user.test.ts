import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vite-plus/test";
import { auth } from "../../apps/api/src/auth";
import db, { schema } from "../../apps/api/src/database";
import { createApp } from "../../apps/api/src/index";
import { mockAuthenticatedSession } from "./helpers/auth";
import { resetTestDatabase } from "./helpers/database";
import { createWorkspaceMember } from "./helpers/fixtures";
import { readErrorBody } from "./helpers/error-body";

describe("GET /api/user/me", () => {
  beforeEach(resetTestDatabase);

  it("returns only the key owner for header and bearer credentials", async () => {
    await createWorkspaceMember({ userName: "Other user" });
    const { user } = await createWorkspaceMember({ userName: "Key owner" });
    const { key } = await auth.api.createApiKey({
      body: { userId: user.id, name: "Current user test" },
    });
    const { app } = createApp();

    const response = await app.request("/api/user/me", {
      headers: { "x-api-key": key },
    });
    expect(response.status).toBe(200);
    const owner = await response.json();
    expect(owner).toEqual({
      id: user.id,
      name: user.name,
      email: user.email,
      image: user.image,
      role: user.role,
      managedProfileFields: [],
    });

    const bearer = await app.request("/api/user/me", {
      headers: { authorization: `Bearer ${key}` },
    });
    expect(bearer.status).toBe(200);
    expect(await bearer.json()).toEqual(owner);
  });

  it("rejects missing credentials", async () => {
    const { app } = createApp();
    const response = await app.request("/api/user/me");

    expect(response.status).toBe(401);
    expect(await readErrorBody(response)).toMatchObject({
      message: "Unauthorized",
      code: "UNAUTHORIZED",
    });
  });

  it.each(["disabled", "expired"])("rejects a %s API key", async (state) => {
    const { user } = await createWorkspaceMember();
    const { id, key } = await auth.api.createApiKey({
      body: { userId: user.id, name: "Current user test" },
    });
    await db
      .update(schema.apikeyTable)
      .set(
        state === "disabled" ? { enabled: false } : { expiresAt: new Date(0) },
      )
      .where(eq(schema.apikeyTable.id, id));
    const { app } = createApp();

    const response = await app.request("/api/user/me", {
      headers: { Authorization: `Bearer ${key}` },
    });

    expect(response.status).toBe(401);
    expect(await readErrorBody(response)).toMatchObject({
      message: "Unauthorized",
      code: "UNAUTHORIZED",
    });
  });

  it("returns 404 when the authenticated user no longer exists", async () => {
    const { user } = await createWorkspaceMember();
    // Preserve the authenticated identity to simulate deletion before the lookup.
    mockAuthenticatedSession(user);
    await db.delete(schema.userTable).where(eq(schema.userTable.id, user.id));
    const { app } = createApp();

    const response = await app.request("/api/user/me");

    expect(response.status).toBe(404);
    expect(await readErrorBody(response)).toMatchObject({
      message: "User not found",
      code: "NOT_FOUND",
    });
  });
});
