import { describe, expect, it } from "vite-plus/test";
import { getAuthEmailSubjects } from "./auth-email-subjects";

describe("getAuthEmailSubjects", () => {
  it("writes Danish subjects for a Danish locale", () => {
    const subjects = getAuthEmailSubjects("da-DK", "Acme");
    expect(subjects.magicLinkSubject).toBe("Login-link til Acme");
    expect(subjects.otpSubject("123456")).toBe("123456 er din Acme-loginkode");
    expect(subjects.passwordResetSubject).toBe("Nulstil din Acme-adgangskode");
  });

  it("matches by language, including underscore tags", () => {
    expect(getAuthEmailSubjects("de_AT", "Acme").magicLinkSubject).toBe(
      "Anmeldelink für Acme",
    );
  });

  it("uses Traditional Chinese only for zh-TW", () => {
    expect(getAuthEmailSubjects("zh-TW", "Acme").magicLinkSubject).toBe(
      "Acme 登入連結",
    );
    expect(getAuthEmailSubjects("zh-CN", "Acme").magicLinkSubject).toBe(
      "Login for Acme",
    );
  });

  it("falls back to English for inherited property names", () => {
    const subjects = getAuthEmailSubjects("constructor", "Acme");
    expect(subjects.magicLinkSubject).toBe("Login for Acme");
    expect(subjects.otpSubject("123456")).toBe(
      "123456 is your Acme sign-in code",
    );
    expect(subjects.passwordResetSubject).toBe("Reset your Acme password");
  });

  it("falls back to English", () => {
    expect(getAuthEmailSubjects(null).passwordResetSubject).toBe(
      "Reset your Kaneo password",
    );
  });
});
