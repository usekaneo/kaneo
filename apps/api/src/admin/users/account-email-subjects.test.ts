import { describe, expect, it } from "vite-plus/test";
import { accountEmailSubject } from "./account-email-subjects";

describe("accountEmailSubject", () => {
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
});
