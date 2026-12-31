import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vite-plus/test";
import db, { schema } from "../../apps/api/src/database";
import { createApp } from "../../apps/api/src/index";
import { signInWithRole } from "./helpers/admin/instance-roles";
import { resetTestDatabase } from "./helpers/database";
import { createWorkspaceMember } from "./helpers/fixtures";

async function fixture() {
  const { app } = createApp();
  const admin = await signInWithRole(app, "admin");
  const { user } = await createWorkspaceMember();
  const update = (data: Record<string, unknown>) =>
    app.request("/api/auth/admin/update-user", {
      method: "POST",
      headers: { "content-type": "application/json", cookie: admin.cookies },
      body: JSON.stringify({ userId: user.id, data }),
    });
  return { user, update };
}

async function loadUser(userId: string) {
  const [user] = await db
    .select({
      email: schema.userTable.email,
      emailVerified: schema.userTable.emailVerified,
      name: schema.userTable.name,
    })
    .from(schema.userTable)
    .where(eq(schema.userTable.id, userId));
  return user;
}

describe("API integration: admin email change", () => {
  beforeEach(resetTestDatabase);

  it("clears emailVerified when an administrator changes a user's email", async () => {
    const { user, update } = await fixture();
    expect((await loadUser(user.id))?.emailVerified).toBe(true);

    const response = await update({
      email: "renamed@example.com",
    });

    expect(response.status).toBe(200);
    expect(await loadUser(user.id)).toMatchObject({
      email: "renamed@example.com",
      emailVerified: false,
    });
  });

  it("keeps emailVerified when the submitted email only differs in case", async () => {
    const { user, update } = await fixture();

    const response = await update({
      email: user.email.toUpperCase(),
      name: "Renamed Member",
    });

    expect(response.status).toBe(200);
    expect(await loadUser(user.id)).toMatchObject({
      email: user.email,
      emailVerified: true,
      name: "Renamed Member",
    });
  });

  it("keeps emailVerified when the update does not touch the email", async () => {
    const { user, update } = await fixture();

    const response = await update({
      name: "Renamed Member",
    });

    expect(response.status).toBe(200);
    expect(await loadUser(user.id)).toMatchObject({
      emailVerified: true,
      name: "Renamed Member",
    });
  });
});
