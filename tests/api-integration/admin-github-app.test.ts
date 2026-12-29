import { createHmac, generateKeyPairSync } from "node:crypto";
import { and, eq } from "drizzle-orm";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";
import db, { schema } from "../../apps/api/src/database";
import { createApp } from "../../apps/api/src/index";
import { invalidateSavedGithubApp } from "../../apps/api/src/instance-github/get-saved-github-app";
import { invalidateInstanceSettings } from "../../apps/api/src/instance-settings/get-instance-settings";
import { getGithubApp } from "../../apps/api/src/plugins/github/utils/github-app";
import {
  insertInstanceRole,
  signInWithRole,
} from "./helpers/admin/instance-roles";
import { resetTestDatabase } from "./helpers/database";
import { readErrorBody } from "./helpers/error-body";

const { privateKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
  privateKeyEncoding: { type: "pkcs1", format: "pem" },
  publicKeyEncoding: { type: "pkcs1", format: "pem" },
});
const secrets = {
  client_secret: "github-client-secret",
  webhook_secret: "github-webhook-secret",
  pem: privateKey,
};
const origin = "http://localhost:5173";

type App = ReturnType<typeof createApp>["app"];
type Admin = Awaited<ReturnType<typeof signInWithRole>>;

function mockGithub(id = 1001) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = String(input instanceof Request ? input.url : input);
    if (!url.startsWith("https://api.github.com/app-manifests/")) {
      throw new Error(`Unexpected request to ${url}`);
    }
    if (url.includes("bad-code")) return new Response("{}", { status: 404 });
    return Response.json(
      {
        id,
        slug: "kaneo-test",
        name: "Kaneo test",
        owner: { login: "octo" },
        client_id: `Iv1.client${id}`,
        ...secrets,
      },
      { status: 201 },
    );
  });
}

async function setUp() {
  const { app } = createApp();
  return { app, admin: await signInWithRole(app, "admin") };
}

async function start(admin: Admin, body = {}) {
  const response = await admin.api("/github-app/setup", {
    method: "POST",
    body: { organization: null, allowOtherAccounts: false, ...body },
  });
  expect(response.status).toBe(200);
  const setup = (await response.json()) as { url: string; manifest: string };
  const url = new URL(setup.url);
  return {
    url,
    state: url.searchParams.get("state") ?? "",
    manifest: JSON.parse(setup.manifest),
  };
}

function finish(admin: Admin, state: string, code = "good-code") {
  return admin.api("/github-app/setup/finish", {
    method: "POST",
    body: { code, state },
  });
}

async function createGithubApp(admin: Admin) {
  const { state } = await start(admin);
  expect((await finish(admin, state)).status).toBe(200);
}

function authPost(app: App, path: string, body: unknown, cookie?: string) {
  return app.request(`/api/auth${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin,
      ...(cookie ? { cookie } : {}),
    },
    body: JSON.stringify(body),
  });
}

const signIn = (app: App) =>
  authPost(app, "/sign-in/social", { provider: "github", callbackURL: "/" });

async function clientId(response: Response) {
  const { url } = (await response.json()) as { url: string };
  return new URL(url).searchParams.get("client_id");
}

async function offersGithub(app: App) {
  const config = (await (await app.request("/api/config")).json()) as {
    hasGithubSignIn: boolean;
  };
  return config.hasGithubSignIn;
}

async function savedApps() {
  return db.select().from(schema.instanceGithubAppTable);
}

beforeEach(async () => {
  for (const name of [
    "GITHUB_APP_ID",
    "GITHUB_APP_NAME",
    "GITHUB_OAUTH_CLIENT_ID",
    "GITHUB_CLIENT_ID",
  ]) {
    vi.stubEnv(name, "");
  }
  vi.stubEnv("NOTIFICATION_SECRET_ENCRYPTION_KEY", "test-encryption-key");
  vi.stubEnv("KANEO_CLIENT_URL", "https://tasks.example.com");
  vi.stubEnv("KANEO_API_URL", "https://tasks.example.com/api");
  await resetTestDatabase();
  invalidateInstanceSettings();
  invalidateSavedGithubApp();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("setup", () => {
  it("asks GitHub for the right App and saves it encrypted", async () => {
    mockGithub();
    const { admin } = await setUp();
    const { url, state, manifest } = await start(admin, {
      organization: "acme",
    });
    expect(url.href).toContain(
      "https://github.com/organizations/acme/settings/apps/new",
    );
    expect(manifest).toMatchObject({
      public: false,
      redirect_url:
        "https://tasks.example.com/dashboard/settings/admin/github-app",
      hook_attributes: {
        url: "https://tasks.example.com/api/github-integration/webhook",
      },
      callback_urls: ["https://tasks.example.com/api/auth/callback/github"],
      default_permissions: { issues: "write", emails: "read" },
    });
    const response = await finish(admin, state);
    const body = await response.text();
    expect(response.status).toBe(200);
    expect(JSON.parse(body).app).toMatchObject({
      owner: "octo",
      installUrl: "https://github.com/apps/kaneo-test/installations/new",
      signInEnabled: false,
      accountLinked: false,
    });
    const rows = JSON.stringify(await savedApps());
    const audit = JSON.stringify(
      await db.select().from(schema.adminAuditLogTable),
    );
    expect(audit).toContain("instance.github_app_created");
    for (const secret of [
      secrets.client_secret,
      secrets.webhook_secret,
      "PRIVATE KEY",
    ]) {
      for (const text of [body, rows, audit])
        expect(text).not.toContain(secret);
    }
    expect(await getGithubApp()).not.toBeNull();
  });

  it("accepts each request once and only from the session that started it", async () => {
    const fetchMock = mockGithub();
    const { app, admin } = await setUp();
    const other = await signInWithRole(app, "admin");
    const { state } = await start(admin);
    for (const [who, value] of [
      [admin, "x".repeat(43)],
      [other, state],
      // The other administrator's attempt used it up.
      [admin, state],
    ] as const) {
      const response = await finish(who, value);
      expect(response.status).toBe(400);
      expect((await readErrorBody(response)).code).toBe("GITHUB_SETUP_EXPIRED");
    }
    const expired = await start(admin);
    await db.update(schema.verificationTable).set({ expiresAt: new Date(0) });
    expect((await finish(admin, expired.state)).status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await savedApps()).toEqual([]);
  });

  it("saves nothing when GitHub refuses the code, and never replaces an App", async () => {
    mockGithub();
    const { admin } = await setUp();
    const failed = await start(admin);
    expect((await finish(admin, failed.state, "bad-code")).status).toBe(502);
    expect(await savedApps()).toEqual([]);
    const second = await start(admin);
    await createGithubApp(admin);
    expect((await finish(admin, second.state)).status).toBe(409);
    expect(
      (
        await admin.api("/github-app/setup", {
          method: "POST",
          body: { organization: null, allowOtherAccounts: false },
        })
      ).status,
    ).toBe(409);
  });

  it.each([
    ["KANEO_CLIENT_URL", "http://localhost:5173", "PUBLIC_URL_REQUIRED"],
    ["KANEO_API_URL", "https://10.0.0.5/api", "PUBLIC_URL_REQUIRED"],
    ["NOTIFICATION_SECRET_ENCRYPTION_KEY", "", "ENCRYPTION_KEY_MISSING"],
    ["GITHUB_APP_ID", "42", "SETTING_LOCKED_BY_ENV"],
  ])("refuses to start with %s=%s", async (name, value, code) => {
    const { admin } = await setUp();
    vi.stubEnv(name, value);
    const response = await admin.api("/github-app/setup", {
      method: "POST",
      body: { organization: null, allowOtherAccounts: false },
    });
    expect(response.status).toBe(409);
    expect((await readErrorBody(response)).code).toBe(code);
  });

  it.each(["../evil", "a/b", "-acme", "a b"])(
    "rejects the organization %s",
    async (organization) => {
      const { admin } = await setUp();
      const response = await admin.api("/github-app/setup", {
        method: "POST",
        body: { organization, allowOtherAccounts: false },
      });
      expect(response.status).toBe(400);
    },
  );

  it("refuses custom roles", async () => {
    mockGithub();
    const { app, admin } = await setUp();
    await createGithubApp(admin);
    await insertInstanceRole("operator", ["instance:settings", "system:read"]);
    const operator = await signInWithRole(app, "operator");
    for (const [path, init] of [
      ["/github-app", {}],
      ["/github-app", { method: "DELETE" }],
      ["/github-app/sign-in", { method: "PUT", body: { enabled: true } }],
    ] as const) {
      expect((await operator.api(path, init)).status).toBe(403);
    }
    expect(await savedApps()).toHaveLength(1);
  });
});

describe("account linking and sign-in", () => {
  it("allows linking right away but keeps sign-in off until an admin links and turns it on", async () => {
    mockGithub();
    const { app, admin } = await setUp();
    await createGithubApp(admin);
    expect(await offersGithub(app)).toBe(false);
    const refused = await signIn(app);
    expect(refused.status).toBe(403);

    const link = await authPost(
      app,
      "/link-social",
      { provider: "github", callbackURL: "/" },
      admin.cookies,
    );
    expect(await clientId(link)).toBe("Iv1.client1001");

    const turn = (enabled: boolean) =>
      admin.api("/github-app/sign-in", { method: "PUT", body: { enabled } });
    // A link made with an earlier App proves nothing about this one.
    await db.insert(schema.accountTable).values({
      accountId: "77",
      providerId: "github",
      userId: admin.userId,
      updatedAt: new Date(0),
    });
    const early = await turn(true);
    expect(early.status).toBe(409);
    expect((await readErrorBody(early)).code).toBe("GITHUB_LINK_REQUIRED");

    await db
      .update(schema.accountTable)
      .set({ updatedAt: new Date(Date.now() + 1000) })
      .where(
        and(
          eq(schema.accountTable.userId, admin.userId),
          eq(schema.accountTable.providerId, "github"),
        ),
      );
    expect((await turn(true)).status).toBe(200);
    expect(await offersGithub(app)).toBe(true);
    expect(await clientId(await signIn(app))).toBe("Iv1.client1001");
    expect((await turn(false)).status).toBe(200);
    expect((await signIn(app)).status).toBe(403);
  });

  it("uses a new App's credentials without a restart", async () => {
    mockGithub();
    const { app, admin } = await setUp();
    await createGithubApp(admin);
    const first = await getGithubApp();
    expect((await admin.api("/github-app", { method: "DELETE" })).status).toBe(
      200,
    );
    expect(await getGithubApp()).toBeNull();
    vi.restoreAllMocks();
    mockGithub(2002);
    await createGithubApp(admin);
    expect((await getGithubApp()) === first).toBe(false);
    const link = await authPost(
      app,
      "/link-social",
      { provider: "github", callbackURL: "/" },
      admin.cookies,
    );
    expect(await clientId(link)).toBe("Iv1.client2002");
  });

  it("leaves environment credentials in charge of sign-in", async () => {
    mockGithub();
    const { app, admin } = await setUp();
    await createGithubApp(admin);
    vi.stubEnv("GITHUB_OAUTH_CLIENT_ID", "env-client");
    vi.stubEnv("GITHUB_OAUTH_CLIENT_SECRET", "env-secret");
    expect(await offersGithub(app)).toBe(true);
    expect((await signIn(app)).status).toBe(200);
    const response = await admin.api("/github-app/sign-in", {
      method: "PUT",
      body: { enabled: false },
    });
    expect((await readErrorBody(response)).code).toBe("SETTING_LOCKED_BY_ENV");
  });
});

describe("webhooks", () => {
  function deliver(app: App, secret: string) {
    const body = JSON.stringify({ zen: "Design for failure." });
    const signature = createHmac("sha256", secret).update(body).digest("hex");
    return app.request("/api/github-integration/webhook", {
      method: "POST",
      headers: {
        "x-hub-signature-256": `sha256=${signature}`,
        "x-github-event": "ping",
        "x-github-delivery": "1",
      },
      body,
    });
  }

  it("trusts the saved App's secret and stops as soon as it is removed", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mockGithub();
    const { app, admin } = await setUp();
    expect((await deliver(app, secrets.webhook_secret)).status).toBe(400);
    await createGithubApp(admin);
    expect((await deliver(app, secrets.webhook_secret)).status).toBe(200);
    expect((await deliver(app, "someone-elses-secret")).status).toBe(400);
    // Removed by another API instance, so this one still has it cached.
    await db.delete(schema.instanceGithubAppTable);
    expect((await deliver(app, secrets.webhook_secret)).status).toBe(400);
  });
});

describe("what depends on the App", () => {
  it("counts people who can only sign in with GitHub", async () => {
    mockGithub();
    const { admin } = await setUp();
    await createGithubApp(admin);
    const people = [
      { id: "github-only", other: null },
      { id: "github-and-google", other: "google" },
    ];
    for (const { id, other } of people) {
      await db.insert(schema.userTable).values({
        id,
        name: id,
        email: `${id}@example.com`,
        emailVerified: true,
      });
      for (const providerId of ["github", other]) {
        if (!providerId) continue;
        await db.insert(schema.accountTable).values({
          accountId: `${id}-${providerId}`,
          providerId,
          userId: id,
          updatedAt: new Date(),
        });
      }
    }
    const response = await admin.api("/github-app");
    expect(await response.json()).toMatchObject({ githubOnlyUsers: 1 });
  });
});
