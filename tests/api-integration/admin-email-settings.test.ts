import * as email from "@kaneo/email";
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
import { invalidateSavedEmail } from "../../apps/api/src/instance-email/get-saved-email";
import { resolveSavedDelivery } from "../../apps/api/src/instance-email/resolve-saved-delivery";
import { invalidateInstanceSettings } from "../../apps/api/src/instance-settings/get-instance-settings";
import {
  insertInstanceRole,
  signInWithRole,
} from "./helpers/admin/instance-roles";
import { readAuditLog } from "./helpers/admin/read-audit-log";
import { encryptSecret } from "../../apps/api/src/notification-preferences/secrets";
import { resetTestDatabase } from "./helpers/database";
import { readErrorBody } from "./helpers/error-body";

const PASSWORD = "smtp-password-for-tests";
// A public literal address, so no test depends on DNS.
const settings = {
  host: "203.0.114.10",
  port: 587,
  secure: false,
  username: "mailer",
  password: PASSWORD,
  from: "Kaneo <kaneo@example.com>",
};
const { password: _password, ...withoutPassword } = settings;

type App = ReturnType<typeof createApp>["app"];

async function setUp() {
  const { app } = createApp();
  return { app, admin: await signInWithRole(app, "admin") };
}

async function publicConfig(app: App) {
  const response = await app.request("/api/config");
  return (await response.json()) as {
    hasSmtp: boolean;
    disableEmailOtpSignIn: boolean;
    hasPasswordFallback: boolean;
  };
}

function markTested() {
  return db.update(schema.instanceEmailTable).set({ testedAt: new Date() });
}

function authPost(app: App, path: string, body: unknown) {
  return app.request(`/api/auth${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: "http://localhost:5173",
    },
    body: JSON.stringify(body),
  });
}

function requestCode(app: App, address: string) {
  return authPost(app, "/email-otp/send-verification-otp", {
    email: address,
    type: "sign-in",
  });
}

beforeEach(async () => {
  vi.stubEnv("NOTIFICATION_SECRET_ENCRYPTION_KEY", "test-encryption-key");
  await resetTestDatabase();
  invalidateInstanceSettings();
  invalidateSavedEmail();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("access", () => {
  it("refuses a custom role even with every permission it can hold", async () => {
    const { app, admin } = await setUp();
    await admin.api("/email", { method: "PUT", body: settings });
    await insertInstanceRole("operator", ["instance:settings", "system:read"]);
    const operator = await signInWithRole(app, "operator");
    for (const [path, init] of [
      ["/email", {}],
      [
        "/email",
        { method: "PUT", body: { ...settings, host: "203.0.114.66" } },
      ],
      ["/email", { method: "DELETE" }],
      ["/email/code-sign-in", { method: "PUT", body: { enabled: true } }],
    ] as const) {
      const response = await operator.api(path, init);
      expect(response.status).toBe(403);
    }
    const [row] = await db.select().from(schema.instanceEmailTable);
    expect(row?.host).toBe(settings.host);
  });
});

describe("saving", () => {
  it("encrypts the password and never returns or logs it", async () => {
    const { admin } = await setUp();
    const response = await admin.api("/email", {
      method: "PUT",
      body: settings,
    });
    const body = await response.text();
    expect(response.status).toBe(200);
    expect(JSON.parse(body).saved).toMatchObject({
      host: settings.host,
      passwordConfigured: true,
      testedAt: null,
      codeSignInEnabled: false,
    });
    const [row] = await db.select().from(schema.instanceEmailTable);
    expect(row?.passwordEncrypted).toMatch(/^enc:v1:/);
    const audit = JSON.stringify(
      await db.select().from(schema.adminAuditLogTable),
    );
    expect(audit).toContain("instance.email_updated");
    for (const text of [body, audit]) {
      expect(text).not.toContain(PASSWORD);
      expect(text).not.toContain("enc:v1:");
    }
    expect((await resolveSavedDelivery())?.transport).toMatchObject({
      host: settings.host,
      requireTLS: true,
      auth: { user: "mailer", pass: PASSWORD },
    });
  });

  it("keeps the working server when the new one can't be used", async () => {
    const { app, admin } = await setUp();
    await admin.api("/email", { method: "PUT", body: settings });
    await db
      .update(schema.instanceEmailTable)
      .set({ testedAt: new Date(), codeSignInEnabled: true });
    invalidateSavedEmail();
    const [before] = await db.select().from(schema.instanceEmailTable);
    const check = vi.spyOn(email, "verifySmtpDelivery").mockResolvedValue({
      status: "failed",
      code: "EAUTH",
      responseCode: 535,
    });
    const response = await admin.api("/email", {
      method: "PUT",
      body: { ...settings, host: "203.0.114.66", password: "typo" },
    });
    expect(response.status).toBe(400);
    expect((await readErrorBody(response)).code).toBe("SMTP_CONNECTION_FAILED");
    expect(check.mock.calls[0]?.[0].transport).toMatchObject({
      host: "203.0.114.66",
      auth: { pass: "typo" },
    });
    expect(await db.select().from(schema.instanceEmailTable)).toEqual([before]);
    expect((await publicConfig(app)).disableEmailOtpSignIn).toBe(false);
  });

  it("encrypts a pasted ciphertext again instead of decrypting it later", async () => {
    const { admin } = await setUp();
    const stolen = encryptSecret("another user's token") ?? "";
    await admin.api("/email", {
      method: "PUT",
      body: { ...settings, password: stolen },
    });
    expect((await resolveSavedDelivery())?.transport.auth).toMatchObject({
      pass: stolen,
    });
  });

  it("rejects a stale sender edit when the password changes during verification", async () => {
    const { admin } = await setUp();
    const save = (body: object) => admin.api("/email", { method: "PUT", body });
    expect((await save(settings)).status).toBe(200);
    vi.spyOn(email, "verifySmtpDelivery").mockImplementationOnce(async () => {
      const rotation = await save({ ...settings, password: "rotated" });
      expect(rotation.status).toBe(200);
      return { status: "ok" };
    });
    const stale = await save({ ...withoutPassword, from: "new@example.com" });
    expect(stale.status).toBe(409);
    expect((await readErrorBody(stale)).code).toBe("SMTP_SETTINGS_CHANGED");
    expect(await resolveSavedDelivery()).toMatchObject({
      from: settings.from,
      transport: { auth: { pass: "rotated" } },
    });
  });

  it("preserves the tested sender if verification becomes required during a save", async () => {
    const { admin } = await setUp();
    await admin.api("/email", { method: "PUT", body: settings });
    await markTested();
    vi.spyOn(email, "verifySmtpDelivery").mockImplementationOnce(async () => {
      const response = await admin.api("/settings", {
        method: "PATCH",
        body: { requireEmailVerification: true },
      });
      expect(response.status).toBe(200);
      return { status: "ok" };
    });
    const edit = await admin.api("/email", {
      method: "PUT",
      body: { ...withoutPassword, from: "other@example.com" },
    });
    expect(edit.status).toBe(409);
    expect((await readErrorBody(edit)).code).toBe(
      "EMAIL_VERIFICATION_REQUIRED",
    );
    const [saved] = await db.select().from(schema.instanceEmailTable);
    expect(saved).toMatchObject({
      fromAddress: settings.from,
      testedAt: expect.any(Date),
    });
  });

  it("keeps the password only for the same server and username", async () => {
    const { admin } = await setUp();
    await admin.api("/email", { method: "PUT", body: settings });
    for (const change of [
      { host: "203.0.114.66" },
      { port: 465 },
      { username: "other" },
    ]) {
      const response = await admin.api("/email", {
        method: "PUT",
        body: { ...withoutPassword, ...change },
      });
      expect(response.status).toBe(400);
      expect((await readErrorBody(response)).code).toBe(
        "SMTP_PASSWORD_REQUIRED",
      );
    }
    const renamed = await admin.api("/email", {
      method: "PUT",
      body: { ...withoutPassword, from: "new@example.com" },
    });
    expect(renamed.status).toBe(200);
    expect(await resolveSavedDelivery()).toMatchObject({
      from: "new@example.com",
      transport: { auth: { pass: PASSWORD } },
    });
  });

  it.each([
    [{ host: "127.0.0.1" }, "SMTP_HOST_NOT_PUBLIC"],
    [{ host: "169.254.169.254" }, "SMTP_HOST_NOT_PUBLIC"],
    [{ username: null }, "SMTP_USERNAME_REQUIRED"],
  ])("rejects %o", async (change, code) => {
    const { admin } = await setUp();
    const response = await admin.api("/email", {
      method: "PUT",
      body: { ...settings, ...change },
    });
    expect(response.status).toBe(400);
    expect((await readErrorBody(response)).code).toBe(code);
    expect(await db.select().from(schema.instanceEmailTable)).toEqual([]);
  });

  it.each([
    { host: "https://smtp.example.com" },
    { host: "smtp.example.com:587" },
    { from: "Kaneo" },
    { from: "a@example.com\r\nBcc: b@example.com" },
  ])("rejects malformed %o", async (change) => {
    const { admin } = await setUp();
    const response = await admin.api("/email", {
      method: "PUT",
      body: { ...settings, ...change },
    });
    expect(response.status).toBe(400);
  });

  it("needs an encryption key to store a password", async () => {
    vi.stubEnv("NOTIFICATION_SECRET_ENCRYPTION_KEY", "");
    const { admin } = await setUp();
    const response = await admin.api("/email", {
      method: "PUT",
      body: settings,
    });
    expect(response.status).toBe(409);
    expect((await readErrorBody(response)).code).toBe("ENCRYPTION_KEY_MISSING");
  });
});

describe("sign-in", () => {
  it("keeps passwords until a tested admin turns codes on", async () => {
    const { app, admin } = await setUp();
    const sendOtp = vi.spyOn(email, "sendOtpEmail");
    await admin.api("/email", { method: "PUT", body: settings });
    expect(await publicConfig(app)).toMatchObject({
      hasSmtp: true,
      disableEmailOtpSignIn: true,
    });
    expect((await requestCode(app, admin.email)).status).toBe(403);
    const magicLink = await authPost(app, "/sign-in/magic-link", {
      email: admin.email,
    });
    expect(magicLink.status).toBe(403);
    expect(sendOtp).not.toHaveBeenCalled();

    const turnOn = () =>
      admin.api("/email/code-sign-in", {
        method: "PUT",
        body: { enabled: true },
      });
    const early = await turnOn();
    expect(early.status).toBe(409);
    expect((await readErrorBody(early)).code).toBe("SMTP_TEST_REQUIRED");

    vi.spyOn(email, "sendTestEmail").mockResolvedValue({ success: true });
    expect(
      (await admin.api("/system/test-email", { method: "POST" })).status,
    ).toBe(200);
    expect((await turnOn()).status).toBe(200);
    expect((await publicConfig(app)).disableEmailOtpSignIn).toBe(false);
    expect(await publicConfig(app)).toMatchObject({
      hasPasswordFallback: true,
    });
    expect((await requestCode(app, admin.email)).status).toBe(200);
    await vi.waitFor(() => expect(sendOtp).toHaveBeenCalledOnce());
    const [[, , sent]] = sendOtp.mock.calls as [[string, unknown, unknown]];
    const { otp } = sent as { otp: string };

    // A later mistake falls back to passwords instead of locking people out.
    await admin.api("/email", {
      method: "PUT",
      body: { ...settings, host: "203.0.114.66" },
    });
    expect((await publicConfig(app)).disableEmailOtpSignIn).toBe(true);
    expect((await turnOn()).status).toBe(409);
    // A code sent before the change must not sign anyone in after it.
    const redeemed = await authPost(app, "/sign-in/email-otp", {
      email: admin.email,
      otp,
    });
    expect(redeemed.status).toBe(403);
  });

  it("keeps outstanding codes disabled after the server is removed", async () => {
    const { app, admin } = await setUp();
    const send = vi.spyOn(email, "sendOtpEmail");
    await admin.api("/email", { method: "PUT", body: settings });
    await markTested();
    const toggle = (enabled: boolean) =>
      admin.api("/email/code-sign-in", {
        method: "PUT",
        body: { enabled },
      });
    expect((await toggle(true)).status).toBe(200);
    expect((await requestCode(app, admin.email)).status).toBe(200);
    await vi.waitFor(() => expect(send).toHaveBeenCalledOnce());
    const { otp } = send.mock.calls[0]![2] as { otp: string };
    const redeem = () =>
      authPost(app, "/sign-in/email-otp", { email: admin.email, otp });
    expect((await toggle(false)).status).toBe(200);
    expect((await redeem()).status).toBe(403);
    expect((await admin.api("/email", { method: "DELETE" })).status).toBe(200);
    expect((await redeem()).status).toBe(403);
    expect((await publicConfig(app)).disableEmailOtpSignIn).toBe(true);
    expect(
      (await authPost(app, "/sign-in/magic-link", { email: admin.email }))
        .status,
    ).toBe(403);
  });

  it("lets other roles send a test without vouching for the settings", async () => {
    const { app, admin } = await setUp();
    await admin.api("/email", { method: "PUT", body: settings });
    await insertInstanceRole("monitor", ["system:read"]);
    const monitor = await signInWithRole(app, "monitor");
    vi.spyOn(email, "sendTestEmail").mockResolvedValue({ success: true });
    expect(
      (await monitor.api("/system/test-email", { method: "POST" })).status,
    ).toBe(200);
    const [row] = await db.select().from(schema.instanceEmailTable);
    expect(row?.testedAt).toBeNull();
  });

  it("does not credit a test to settings saved while it was sending", async () => {
    const { admin } = await setUp();
    await admin.api("/email", { method: "PUT", body: settings });
    vi.spyOn(email, "sendTestEmail").mockImplementation(async () => {
      await admin.api("/email", {
        method: "PUT",
        body: { ...settings, host: "203.0.114.66" },
      });
      return { success: true };
    });
    await admin.api("/system/test-email", { method: "POST" });
    const [row] = await db.select().from(schema.instanceEmailTable);
    expect(row).toMatchObject({ host: "203.0.114.66", testedAt: null });
  });
});

describe("environment settings", () => {
  it("win over saved settings, lock changes, and keep offering codes", async () => {
    const { app, admin } = await setUp();
    await admin.api("/email", { method: "PUT", body: settings });
    vi.spyOn(email, "isSmtpConfigured").mockReturnValue(true);
    expect(await publicConfig(app)).toMatchObject({
      hasSmtp: true,
      disableEmailOtpSignIn: false,
      hasPasswordFallback: false,
    });
    expect(await (await admin.api("/email")).json()).toMatchObject({
      lockedByEnv: true,
    });
    for (const [path, body] of [
      ["/email", settings],
      ["/email/code-sign-in", { enabled: true }],
    ] as const) {
      const response = await admin.api(path, { method: "PUT", body });
      expect(response.status).toBe(409);
      expect((await readErrorBody(response)).code).toBe(
        "SETTING_LOCKED_BY_ENV",
      );
    }
    expect((await admin.api("/email", { method: "DELETE" })).status).toBe(200);
  });
});

describe("removing", () => {
  it("never leaves verification required without a mail server", async () => {
    const { admin } = await setUp();
    for (let round = 0; round < 8; round++) {
      await admin.api("/settings", {
        method: "PATCH",
        body: { requireEmailVerification: false },
      });
      await admin.api("/email", { method: "PUT", body: settings });
      await markTested();
      await Promise.all([
        admin.api("/email", { method: "DELETE" }),
        admin.api("/settings", {
          method: "PATCH",
          body: { requireEmailVerification: true },
        }),
      ]);
      const [mail] = await db.select().from(schema.instanceEmailTable);
      const [instance] = await db.select().from(schema.instanceSettingsTable);
      expect(Boolean(instance?.requireEmailVerification) && !mail).toBe(false);
    }
  });

  it("ignores a cached mail server when requiring verification", async () => {
    const { app, admin } = await setUp();
    await admin.api("/email", { method: "PUT", body: settings });
    await publicConfig(app);
    // Another API instance removed it, so this one still has it cached.
    await db.delete(schema.instanceEmailTable);
    const response = await admin.api("/settings", {
      method: "PATCH",
      body: { requireEmailVerification: true },
    });
    expect(response.status).toBe(400);
  });

  it("waits until email verification is off, then deletes the password", async () => {
    const { app, admin } = await setUp();
    await admin.api("/email", { method: "PUT", body: settings });
    const requireVerification = (requireEmailVerification: boolean) =>
      admin.api("/settings", {
        method: "PATCH",
        body: { requireEmailVerification },
      });
    // An untested server could leave new sign-ups waiting forever.
    const readSettings = async () => (await admin.api("/settings")).json();
    expect(await readSettings()).toMatchObject({
      emailDeliveryConfigured: true,
      canRequireEmailVerification: false,
    });
    expect((await requireVerification(true)).status).toBe(400);
    vi.spyOn(email, "sendTestEmail").mockResolvedValue({ success: true });
    expect(
      (await admin.api("/system/test-email", { method: "POST" })).status,
    ).toBe(200);
    expect(await readSettings()).toMatchObject({
      canRequireEmailVerification: true,
    });
    expect((await requireVerification(true)).status).toBe(200);
    expect((await admin.api("/email", { method: "DELETE" })).status).toBe(409);
    await requireVerification(false);
    expect((await admin.api("/email", { method: "DELETE" })).status).toBe(200);
    expect(await db.select().from(schema.instanceEmailTable)).toEqual([]);
    expect((await publicConfig(app)).hasSmtp).toBe(false);
    expect(JSON.stringify(await readAuditLog())).toContain(
      "instance.email_removed",
    );
  });
});
