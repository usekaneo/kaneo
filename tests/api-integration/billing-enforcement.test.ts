import { createHash, randomUUID } from "node:crypto";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";
import db, { schema } from "../../apps/api/src/database";
import { createApp } from "../../apps/api/src/index";
import { mockAnonymousSession, mockAuthenticatedSession } from "./helpers/auth";
import { resetTestDatabase } from "./helpers/database";
import {
  createProjectFixture,
  createWorkspaceMember,
} from "./helpers/fixtures";

async function createTask(
  values: Partial<typeof schema.workspaceBillingTable.$inferInsert>,
) {
  const { user, workspace } = await createWorkspaceMember({ role: "owner" });
  const { project } = await createProjectFixture({ workspaceId: workspace.id });
  await db.insert(schema.workspaceBillingTable).values({
    workspaceId: workspace.id,
    foundingFree: false,
    trialEndsAt: new Date(Date.now() - 60_000),
    ...values,
  });
  mockAuthenticatedSession(user);
  const { app } = createApp();
  return app.request(`/api/task/${project.id}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      title: "Billing gate task",
      description: "",
      priority: "low",
      status: "to-do",
    }),
  });
}

describe("API integration: billing enforcement", () => {
  beforeAll(() => {
    vi.stubEnv("KANEO_CLOUD", "true");
    vi.stubEnv("CREEM_API_KEY", "creem_test_dummy");
    vi.stubEnv("CREEM_WEBHOOK_SECRET", "whsec_dummy");
  });
  afterAll(() => vi.unstubAllEnvs());
  beforeEach(resetTestDatabase);

  it("restricts billing reads to workspace members with a session", async () => {
    const member = await createWorkspaceMember({ role: "owner" });
    const key = `kaneo_test_${randomUUID()}`;
    await db.insert(schema.apikeyTable).values({
      referenceId: member.user.id,
      userId: member.user.id,
      key: createHash("sha256").update(key).digest("base64url"),
      name: "Billing test key",
      createdAt: new Date(),
      updatedAt: new Date(),
      permissions: JSON.stringify({ task: ["read"] }),
      enabled: true,
    });
    const { app } = createApp();
    const path = `/api/billing/${member.workspace.id}`;
    mockAnonymousSession();

    expect(
      (
        await app.request(path, {
          headers: { authorization: `Bearer ${key}` },
        })
      ).status,
    ).toBe(403);

    const outsider = await createWorkspaceMember();
    mockAuthenticatedSession(outsider.user);
    expect((await app.request(path)).status).toBe(404);

    mockAuthenticatedSession(member.user);
    expect((await app.request(path)).status).toBe(200);
  });

  it("blocks task creation with 402 when the trial has expired", async () => {
    expect((await createTask({})).status).toBe(402);
  });

  it("allows task creation during an active trial", async () => {
    const response = await createTask({
      trialEndsAt: new Date(Date.now() + 60_000),
    });
    expect(response.status).toBe(200);
  });

  it("allows task creation for founding-free workspaces", async () => {
    expect((await createTask({ foundingFree: true })).status).toBe(200);
  });

  it("allows task creation with an active subscription", async () => {
    const response = await createTask({
      status: "active",
      plan: "personal",
      creemSubscriptionId: "sub-active",
    });
    expect(response.status).toBe(200);
  });
});
