import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { getSmtpTransportOptions } from "./smtp-config";

describe("getSmtpTransportOptions", () => {
  it("defaults to implicit TLS with certificate checks and the transport's port", () => {
    const options = getSmtpTransportOptions({ SMTP_HOST: "relay.internal" });
    expect(options.secure).toBe(true);
    expect(options.port).toBeUndefined();
    expect(options.tls?.rejectUnauthorized).not.toBe(false);
  });

  it("keeps STARTTLS certificate checks and omits partial credentials", () => {
    const env = {
      SMTP_HOST: "relay.internal",
      SMTP_FROM: "sender@example.test",
      SMTP_SECURE: "false",
    };
    const options = getSmtpTransportOptions({ ...env, SMTP_USER: "me" });
    expect(options).not.toHaveProperty("auth");
    expect(options.tls?.rejectUnauthorized).not.toBe(false);
    expect(
      getSmtpTransportOptions({ ...env, SMTP_PASSWORD: "s" }),
    ).not.toHaveProperty("auth");
  });

  it("rejects the formerly misleading flag instead of disabling STARTTLS", () => {
    expect(() =>
      getSmtpTransportOptions({
        SMTP_SECURE: "false",
        SMTP_IGNORE_TLS: "true",
      }),
    ).toThrow("SMTP_IGNORE_TLS=true is no longer supported");
  });
});

describe("SMTP_PASSWORD_FILE", () => {
  it.each([
    { SMTP_FROM: "kaneo@example.test" },
    { SMTP_HOST: "smtp.example.test" },
  ])("ignores an unused password file when SMTP is disabled: %j", (env) => {
    expect(
      getSmtpTransportOptions({
        ...env,
        SMTP_USER: "me",
        SMTP_PASSWORD_FILE: "/missing/kaneo-smtp-password",
      }).auth,
    ).toBeUndefined();
  });

  it("reads a file secret without its trailing newline", () => {
    const directory = mkdtempSync(path.join(tmpdir(), "kaneo-smtp-"));
    try {
      const file = path.join(directory, "smtp-password");
      writeFileSync(file, "file-secret\n");
      const env = {
        SMTP_HOST: "smtp.example.com",
        SMTP_FROM: "kaneo@example.test",
        SMTP_USER: "me",
        SMTP_PASSWORD_FILE: file,
      };

      expect(getSmtpTransportOptions(env).auth).toEqual({
        user: "me",
        pass: "file-secret",
      });
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it("rejects missing and empty files unless a direct password takes precedence", () => {
    const directory = mkdtempSync(path.join(tmpdir(), "kaneo-smtp-"));
    try {
      const empty = path.join(directory, "empty");
      writeFileSync(empty, "\n");
      const env = {
        SMTP_HOST: "smtp.example.com",
        SMTP_FROM: "kaneo@example.test",
        SMTP_USER: "me",
        SMTP_PASSWORD_FILE: path.join(directory, "missing"),
      };

      expect(() => getSmtpTransportOptions(env)).toThrow(
        "SMTP_PASSWORD_FILE could not be read (ENOENT)",
      );
      expect(() =>
        getSmtpTransportOptions({ ...env, SMTP_PASSWORD_FILE: empty }),
      ).toThrow("SMTP_PASSWORD_FILE points to an empty file");
      expect(
        getSmtpTransportOptions({ ...env, SMTP_PASSWORD: "direct" }).auth,
      ).toEqual({ user: "me", pass: "direct" });
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});
