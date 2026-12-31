import { and, eq } from "drizzle-orm";
import { beforeEach, expect, it, vi } from "vite-plus/test";
import db, { schema } from "../../apps/api/src/database";
import { createApp } from "../../apps/api/src/index";
import { assertPublicDestination } from "../../apps/api/src/utils/assert-public-destination";
import { mockAuthenticatedSession } from "./helpers/auth";
import { resetTestDatabase } from "./helpers/database";
import {
  createProjectFixture,
  createWorkspaceMember,
} from "./helpers/fixtures";

vi.mock("../../apps/api/src/utils/assert-public-destination", () => ({
  assertPublicDestination: vi.fn(),
}));

beforeEach(async () => {
  await resetTestDatabase();
  vi.mocked(assertPublicDestination).mockReset();
});

const webhookUrl = "https://hooks.example.test/receive";
async function setup(type: string) {
  const { user, workspace } = await createWorkspaceMember({ role: "owner" });
  const { project } = await createProjectFixture({ workspaceId: workspace.id });
  mockAuthenticatedSession(user);
  const { app } = createApp();
  const path = `/api/${type}-integration/project/${project.id}`;
  const request = (method: string, body?: object) =>
    app.request(path, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  const where = and(
    eq(schema.integrationTable.projectId, project.id),
    eq(schema.integrationTable.type, type),
  );
  const read = async () => {
    const row = await db.query.integrationTable.findFirst({ where });
    if (!row) throw new Error("Missing integration");
    return { ...row, config: JSON.parse(row.config) };
  };
  return { request, read, where };
}

it.each(["generic-webhook", "mattermost"])(
  "rejects a stale %s change after the destination is replaced",
  async (type) => {
    const { request, read } = await setup(type);
    expect((await request("POST", { webhookUrl })).status).toBe(200);
    const started = Promise.withResolvers<void>();
    const gate = Promise.withResolvers<void>();
    vi.mocked(assertPublicDestination).mockImplementationOnce(() => {
      started.resolve();
      return gate.promise;
    });
    const delayed = request("PATCH", { events: { taskCreated: false } });
    await started.promise;
    const replacement = "https://hooks.example.test/replacement";
    try {
      expect((await request("POST", { webhookUrl: replacement })).status).toBe(
        200,
      );
    } finally {
      gate.resolve();
    }
    expect((await delayed).status).toBe(409);
    expect((await read()).config).toMatchObject({
      webhookUrl: replacement,
      events: { taskCreated: true },
    });
  },
);

it.each(["generic-webhook", "mattermost"])(
  "pauses a %s connection whose address is refused, but won't resume it",
  async (type) => {
    const { request, read } = await setup(type);
    expect((await request("POST", { webhookUrl })).status).toBe(200);
    vi.mocked(assertPublicDestination).mockRejectedValue(new Error("refused"));
    expect((await request("PATCH", { isActive: false })).status).toBe(200);
    expect((await read()).isActive).toBe(false);
    expect((await request("PATCH", { isActive: true })).status).toBe(400);
    const other = "https://hooks.example.test/other";
    expect(
      (await request("PATCH", { isActive: false, webhookUrl: other })).status,
    ).toBe(400);
    expect(await read()).toMatchObject({
      isActive: false,
      config: { webhookUrl },
    });
  },
);

it("keeps delivery history on event changes and resets it for a new target", async () => {
  const { request, read, where } = await setup("generic-webhook");
  const secret = "testing-secret";
  expect((await request("POST", { webhookUrl, secret })).status).toBe(200);
  const { config } = await read();
  const health = { failureCount: 2, lastFailureAt: "2026-01-02T03:04:05.000Z" };
  await db
    .update(schema.integrationTable)
    .set({ config: JSON.stringify({ ...config, health }) })
    .where(where);
  const response = await request("PATCH", {
    events: { taskDeleted: true },
    isActive: false,
  });
  expect(response.status).toBe(200);
  expect(await response.text()).not.toContain(secret);
  expect((await read()).config).toMatchObject({
    health,
    secret,
    events: { taskCreated: true, taskDeleted: true },
  });
  expect(
    (
      await request("PATCH", {
        webhookUrl: "https://fresh.example.test/hook",
        secret: null,
      })
    ).status,
  ).toBe(200);
  const updated = await read();
  expect(updated.isActive).toBe(false);
  expect(updated.config.health).toBeUndefined();
  expect(updated.config.secret).toBeUndefined();
  expect((await request("DELETE")).status).toBe(200);
  expect((await request("DELETE")).status).toBe(404);
  expect(await (await request("GET")).json()).toBeNull();
});

it("keeps a delivery result that arrived during validation", async () => {
  const { request, read, where } = await setup("generic-webhook");
  expect((await request("POST", { webhookUrl })).status).toBe(200);
  const { config } = await read();
  const health = { failureCount: 3 };
  vi.mocked(assertPublicDestination).mockImplementationOnce(async () => {
    await db
      .update(schema.integrationTable)
      .set({ config: JSON.stringify({ ...config, health }) })
      .where(where);
  });
  const result = await request("PATCH", { events: { taskCreated: false } });
  expect(result.status).toBe(200);
  expect((await read()).config).toMatchObject({
    health,
    events: { taskCreated: false },
  });
});
