import { describe, expect, it } from "vite-plus/test";
import { getAuthEmailSubjects } from "./auth-email-subjects";

describe("getAuthEmailSubjects", () => {
  it("includes the code and instance for an underscore locale", () => {
    const subjects = getAuthEmailSubjects("da_DK", "Acme");
    expect(subjects.otpSubject("123456")).toBe("123456 er din Acme-loginkode");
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
    expect(getAuthEmailSubjects("constructor").passwordResetSubject).toBe(
      "Reset your Kaneo password",
    );
  });
});
