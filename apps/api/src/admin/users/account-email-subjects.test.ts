import { describe, expect, it } from "vite-plus/test";
import { accountEmailSubject } from "./account-email-subjects";

describe("accountEmailSubject", () => {
  it("writes Danish subjects for a Danish locale", () => {
    expect(accountEmailSubject("setup", "da-DK", "Acme")).toBe(
      "Opsæt din Acme-konto",
    );
    expect(accountEmailSubject("verification", "da", "Acme")).toBe(
      "Bekræft din e-mailadresse til Acme",
    );
  });

  it("accepts underscore-form tags", () => {
    expect(accountEmailSubject("reset", "da_DK", "Acme")).toBe(
      "Vælg en ny Acme-adgangskode",
    );
  });

  it("falls back to English for inherited property names", () => {
    expect(accountEmailSubject("setup", "constructor", "Acme")).toBe(
      "Set up your Acme account",
    );
  });

  it("falls back to English for a locale without email copy", () => {
    expect(accountEmailSubject("reset", "xx-XX", "Acme")).toBe(
      "Choose a new Acme password",
    );
  });
});
