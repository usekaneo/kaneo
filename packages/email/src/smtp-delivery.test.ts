import { mkdtempSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { sendNotificationEmail } from "./send-email";
import { setSavedSmtpResolver } from "./smtp-delivery";
import { createPlaintextRelay } from "./test-support/smtp-relay";
import { verifySmtpConnection } from "./verify-smtp-connection";

vi.mock("dotenv-mono", () => ({ config: () => {} }));

const data = { title: "Task", message: "Task updated" };
const saved = (port: number) => ({
  from: "saved@example.test",
  transport: { host: "127.0.0.1", port, secure: false },
});

beforeEach(() => {
  vi.stubEnv("SMTP_HOST", "");
  vi.stubEnv("SMTP_FROM", "");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  setSavedSmtpResolver(async () => null);
});

it("sends with saved settings as soon as they exist", async () => {
  const relay = await createPlaintextRelay();
  try {
    expect(await sendNotificationEmail("a@example.test", "Hi", data)).toEqual({
      success: false,
      reason: "SMTP_NOT_CONFIGURED",
    });
    setSavedSmtpResolver(async () => saved(relay.port));
    expect(await verifySmtpConnection(1000)).toEqual({ status: "ok" });
    expect(await sendNotificationEmail("a@example.test", "Hi", data)).toEqual({
      success: true,
    });
    expect(relay.commands.join("\n")).toContain("saved@example.test");
  } finally {
    await relay.close();
  }
});

it("uses environment SMTP from startup, even if its password file goes away", async () => {
  const relay = await createPlaintextRelay();
  const directory = mkdtempSync(join(tmpdir(), "kaneo-smtp-"));
  const passwordFile = join(directory, "password");
  writeFileSync(passwordFile, "startup-password");
  vi.stubEnv("SMTP_USER", "mailer");
  vi.stubEnv("SMTP_PASSWORD_FILE", passwordFile);
  vi.stubEnv("SMTP_HOST", "127.0.0.1");
  vi.stubEnv("SMTP_PORT", String(relay.port));
  vi.stubEnv("SMTP_FROM", "env@example.test");
  vi.stubEnv("SMTP_SECURE", "false");
  vi.stubEnv("SMTP_REQUIRE_TLS", "false");
  try {
    vi.resetModules();
    const fresh = await import("./send-email");
    const resolver = vi.fn(async () => saved(1));
    (await import("./smtp-delivery")).setSavedSmtpResolver(resolver);
    unlinkSync(passwordFile);
    expect(
      await fresh.sendNotificationEmail("a@example.test", "Hi", data),
    ).toEqual({ success: true });
    expect(relay.commands.join("\n")).toContain("env@example.test");
    expect(resolver).not.toHaveBeenCalled();
  } finally {
    await relay.close();
  }
});

it("reports saved settings that can't be used as a failed delivery", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  setSavedSmtpResolver(async () => {
    throw Object.assign(new Error("private detail"), { code: "EDNS" });
  });
  expect(await verifySmtpConnection(1000)).toEqual({
    status: "failed",
    code: "EDNS",
  });
  await expect(
    sendNotificationEmail("a@example.test", "Hi", data),
  ).rejects.toThrow("The notification email could not be sent");
});
