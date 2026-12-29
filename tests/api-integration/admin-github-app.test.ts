import { createHmac, generateKeyPairSync } from "node:crypto";
import { eq } from "drizzle-orm";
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
import { assertGithubAppUnchanged } from "../../apps/api/src/instance-github/assert-github-app-unchanged";
import { assertInstallationUsable } from "../../apps/api/src/instance-github/assert-installation-usable";
import { getGithubAppSlug } from "../../apps/api/src/instance-github/get-github-app-slug";
import { invalidateSavedGithubApp } from "../../apps/api/src/instance-github/get-saved-github-app";
import { invalidateInstanceSettings } from "../../apps/api/src/instance-settings/get-instance-settings";
import { getGithubApp } from "../../apps/api/src/plugins/github/utils/github-app";
import {
  insertInstanceRole,
  signInWithRole,
} from "./helpers/admin/instance-roles";
import { resetTestDatabase } from "./helpers/database";
import {
  createProjectFixture,
  createWorkspaceMember,
} from "./helpers/fixtures";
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

type GithubPerson = { id: number; email: string };

function mockGithub(
  id = 1001,
  person: GithubPerson = { id: 77, email: "octo@example.com" },
  beforeProfile: () => Promise<void> = async () => {},
) {
  return vi
    .spyOn(globalThis, "fetch")
    .mockImplementation(async (input, init) => {
      const url = String(input instanceof Request ? input.url : input);
      if (url.startsWith("https://api.github.com/app-manifests/")) {
        if (url.includes("bad-code"))
          return new Response("{}", { status: 404 });
        return Response.json(
          {
            id,
            slug: `kaneo-test-${id}`,
            name: "Kaneo test",
            owner: { login: "octo", type: "Organization" },
            client_id: `Iv1.client${id}`,
            ...secrets,
          },
          { status: 201 },
        );
      }
      if (url === "https://github.com/login/oauth/access_token") {
        const body = String(init?.body ?? "");
        // Like GitHub, only honor a code for the App that asked for it.
        const issuedFor = new URLSearchParams(body).get("code");
        return new URLSearchParams(body).get("client_id") === issuedFor
          ? Response.json({ access_token: "ghu_test", token_type: "bearer" })
          : Response.json({ error: "bad_verification_code" });
      }
      if (url === "https://api.github.com/user") {
        await beforeProfile();
        return Response.json({
          id: person.id,
          login: "octo",
          name: "Octo",
          avatar_url: "",
        });
      }
      if (url === "https://api.github.com/user/emails") {
        return Response.json([
          { email: person.email, primary: true, verified: true },
        ]);
      }
      throw new Error(`Unexpected request to ${url}`);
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

/** Leave for GitHub, and return a function that comes back approved. */
async function goToGithub(
  app: App,
  path: "/link-social" | "/sign-in/social",
  cookies = "",
) {
  const response = await authPost(
    app,
    path,
    { provider: "github", callbackURL: "/done", errorCallbackURL: "/failed" },
    cookies,
  );
  expect(response.status).toBe(200);
  const url = new URL(((await response.json()) as { url: string }).url);
  const state = url.searchParams.get("state") ?? "";
  const code = url.searchParams.get("client_id") ?? "";
  const jar = [
    cookies,
    ...response.headers.getSetCookie().map((value) => value.split(";")[0]),
  ]
    .filter(Boolean)
    .join("; ");
  return async () => {
    const back = await app.request(
      `https://tasks.example.com/api/auth/callback/github?${new URLSearchParams({ code, state })}`,
      { headers: { cookie: jar } },
    );
    return {
      location: back.headers.get("location") ?? "",
      signedIn: back.headers
        .getSetCookie()
        .some((value) => /session_token=[^;]+/.test(value)),
    };
  };
}

async function linkGithub(app: App, admin: Admin) {
  const comeBack = await goToGithub(app, "/link-social", admin.cookies);
  expect((await comeBack()).location).toContain("/done");
}

const turnSignIn = (admin: Admin, enabled: boolean, appId = "1001") =>
  admin.api("/github-app/sign-in", {
    method: "PUT",
    body: { appId, enabled },
  });

async function currentAppId(admin: Admin) {
  const body = (await (await admin.api("/github-app")).json()) as {
    app: { appId: string };
  };
  return body.app.appId;
}

const removeApp = (admin: Admin, appId: string) =>
  admin.api(`/github-app/${appId}`, { method: "DELETE" });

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
      settingsUrl:
        "https://github.com/organizations/octo/settings/apps/kaneo-test-1001",
      installUrl: "https://github.com/apps/kaneo-test-1001/installations/new",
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
      ["/github-app/1001", { method: "DELETE" }],
      [
        "/github-app/setup",
        {
          method: "POST",
          body: { organization: null, allowOtherAccounts: false },
        },
      ],
      [
        "/github-app/setup/finish",
        { method: "POST", body: { code: "c", state: "x".repeat(43) } },
      ],
      [
        "/github-app/sign-in",
        { method: "PUT", body: { appId: "1001", enabled: true } },
      ],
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
    expect((await signIn(app)).status).toBe(403);
    const early = await turnSignIn(admin, true);
    expect(early.status).toBe(409);
    expect((await readErrorBody(early)).code).toBe("GITHUB_LINK_REQUIRED");

    await linkGithub(app, admin);
    expect((await turnSignIn(admin, true)).status).toBe(200);
    expect(await offersGithub(app)).toBe(true);
    const comeBack = await goToGithub(app, "/sign-in/social");
    expect(await comeBack()).toMatchObject({ signedIn: true });
    expect((await turnSignIn(admin, false)).status).toBe(200);
    expect((await signIn(app)).status).toBe(403);
  });

  describe.each(["turned off", "removed", "replaced by another App"])(
    "a sign-in that comes back after GitHub was %s",
    (change) => {
      it.each([
        ["a new person", { id: 88, email: "stranger@example.com" }],
        [
          "someone whose email matches an account",
          { id: 89, email: "member@example.com" },
        ],
        ["someone already linked", { id: 77, email: "octo@example.com" }],
      ])("changes nothing for %s", async (_, person) => {
        const { app, admin } = await setUp();
        mockGithub();
        await createGithubApp(admin);
        await linkGithub(app, admin);
        await turnSignIn(admin, true);
        await db.insert(schema.userTable).values({
          id: "member",
          name: "Member",
          email: "member@example.com",
          emailVerified: true,
        });
        vi.restoreAllMocks();
        const applyChange = async () => {
          if (change === "turned off") await turnSignIn(admin, false);
          else await db.delete(schema.instanceGithubAppTable);
          if (change !== "replaced by another App") return;
          await db.insert(schema.instanceGithubAppTable).values({
            appId: "2002",
            slug: "other",
            name: "Other",
            owner: "octo",
            ownedByOrganization: false,
            clientId: "Iv1.client2002",
            clientSecretEncrypted: "x",
            webhookSecretEncrypted: "x",
            privateKeyEncrypted: "x",
            signInEnabled: true,
          });
        };
        // The code is already exchanged when the change happens.
        mockGithub(1001, person, applyChange);
        const comeBack = await goToGithub(app, "/sign-in/social");
        const everything = async () => ({
          users: await db
            .select()
            .from(schema.userTable)
            .orderBy(schema.userTable.id),
          accounts: await db
            .select()
            .from(schema.accountTable)
            .orderBy(schema.accountTable.id),
          sessions: await db.$count(schema.sessionTable),
        });
        const before = await everything();
        const result = await comeBack();
        expect(result.location).toContain("GITHUB_SIGN_IN_DISABLED");
        expect(result.signedIn).toBe(false);
        expect(await everything()).toEqual(before);
        const [current] = await savedApps();
        if (change === "replaced by another App") {
          expect(current?.linkedAccountIds).toEqual([]);
        }
      });
    },
  );

  it("lets people sign in while GitHub is on", async () => {
    mockGithub(1001, { id: 88, email: "newcomer@example.com" });
    const { app, admin } = await setUp();
    await createGithubApp(admin);
    await db.update(schema.instanceGithubAppTable).set({ signInEnabled: true });
    invalidateSavedGithubApp();
    const comeBack = await goToGithub(app, "/sign-in/social");
    expect(await comeBack()).toMatchObject({ signedIn: true });
    // Signing in is not the link an administrator needs.
    expect((await savedApps())[0]?.linkedAccountIds).toEqual([]);
  });

  it("stops counting a link once that account is unlinked", async () => {
    mockGithub();
    const { app, admin } = await setUp();
    await createGithubApp(admin);
    await db.insert(schema.accountTable).values({
      accountId: "older",
      providerId: "github",
      userId: admin.userId,
      updatedAt: new Date(),
    });
    await linkGithub(app, admin);
    const [app1001] = await savedApps();
    for (const id of app1001?.linkedAccountIds ?? []) {
      await db
        .delete(schema.accountTable)
        .where(eq(schema.accountTable.id, id));
    }
    expect((await turnSignIn(admin, true)).status).toBe(409);
  });

  it("refuses to save a connection verified through a removed App", async () => {
    mockGithub();
    const { admin } = await setUp();
    await createGithubApp(admin);
    const [app1001] = await savedApps();
    await db.transaction((tx) => assertGithubAppUnchanged(app1001 ?? null, tx));
    await removeApp(admin, "1001");
    await expect(
      db.transaction((tx) => assertGithubAppUnchanged(app1001 ?? null, tx)),
    ).rejects.toMatchObject({ status: 409 });
  });

  it("does not accept a link made through another App", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mockGithub();
    const { app, admin } = await setUp();
    await createGithubApp(admin);
    const comeBack = await goToGithub(app, "/link-social", admin.cookies);
    await linkGithub(app, admin);
    await removeApp(admin, "1001");
    vi.restoreAllMocks();
    mockGithub(2002);
    await createGithubApp(admin);
    // GitHub refuses the first App's code, and its old link doesn't count.
    await comeBack();
    expect((await turnSignIn(admin, true, "2002")).status).toBe(409);
    expect((await turnSignIn(admin, true, "1001")).status).toBe(409);
    await linkGithub(app, admin);
    expect((await turnSignIn(admin, true, "2002")).status).toBe(200);
  });

  it("keeps other providers working when the saved credentials can't be read", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    mockGithub();
    const { app, admin } = await setUp();
    await createGithubApp(admin);
    const google = async () => {
      const response = await authPost(app, "/sign-in/social", {
        provider: "google",
        callbackURL: "/",
      });
      return { status: response.status, body: await response.text() };
    };
    const before = await google();
    vi.stubEnv("NOTIFICATION_SECRET_ENCRYPTION_KEY", "a-different-key");
    expect(await google()).toEqual(before);
    expect(log.mock.calls.flat().join(" ")).toContain("could not be read");
  });

  it("uses a new App's credentials without a restart", async () => {
    mockGithub();
    const { app, admin } = await setUp();
    await createGithubApp(admin);
    const first = await getGithubApp();
    expect((await removeApp(admin, "1001")).status).toBe(200);
    expect(await getGithubApp()).toBeNull();
    vi.restoreAllMocks();
    mockGithub(2002);
    await createGithubApp(admin);
    const second = await getGithubApp();
    expect(second).not.toBeNull();
    expect(second === first).toBe(false);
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
    expect(await clientId(await signIn(app))).toBe("env-client");
    const response = await admin.api("/github-app/sign-in", {
      method: "PUT",
      body: { appId: "1001", enabled: false },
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

  it("pauses projects so they can reconnect with their links, and ignores an old page", async () => {
    mockGithub();
    const { admin } = await setUp();
    await createGithubApp(admin);
    const { workspace } = await createWorkspaceMember({ role: "owner" });
    const { project } = await createProjectFixture({
      workspaceId: workspace.id,
    });
    const [integration] = await db
      .insert(schema.integrationTable)
      .values({
        projectId: project.id,
        type: "github",
        config: "{}",
        isActive: true,
      })
      .returning();
    expect(await (await admin.api("/github-app")).json()).toMatchObject({
      connectedProjects: 1,
    });
    expect((await removeApp(admin, "999")).status).toBe(409);
    expect(await savedApps()).toHaveLength(1);
    expect((await removeApp(admin, await currentAppId(admin))).status).toBe(
      200,
    );
    const [after] = await db.select().from(schema.integrationTable);
    expect(after).toMatchObject({ id: integration?.id, isActive: false });
    // Its installation belonged to the removed App.
    await expect(
      assertInstallationUsable(JSON.parse(after?.config ?? "{}")),
    ).rejects.toMatchObject({ status: 409 });
  });

  it("uses the saved App's name over a leftover environment name", async () => {
    mockGithub();
    const { admin } = await setUp();
    vi.stubEnv("GITHUB_APP_NAME", "old-app");
    expect(await getGithubAppSlug()).toBe("old-app");
    await createGithubApp(admin);
    expect(await getGithubAppSlug()).toBe("kaneo-test-1001");
  });
});
