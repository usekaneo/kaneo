import { describe, expect, it } from "vite-plus/test";
import { buildCreateUserRequest } from "./create-user-values";
import { getAccountSetupMode } from "./get-account-setup-mode";

describe("buildCreateUserRequest", () => {
  it("keeps the assigned role", () => {
    expect(
      buildCreateUserRequest({
        name: "Nora",
        email: "nora@example.com",
        role: "admin",
      })?.role,
    ).toBe("admin");
  });

  it("rejects a blank email", () => {
    expect(
      buildCreateUserRequest({ name: "A", email: " ", role: "user" }),
    ).toBeNull();
  });
});

describe("getAccountSetupMode", () => {
  it("emails a password link by default", () => {
    expect(getAccountSetupMode(undefined)).toBe("email");
  });

  it("warns when email delivery is not configured", () => {
    expect(getAccountSetupMode({ hasSmtp: false })).toBe("noEmail");
  });

  it("creates single sign-on accounts when password sign-up or sign-in is off", () => {
    expect(
      getAccountSetupMode({
        hasSmtp: false,
        disablePasswordRegistration: true,
      }),
    ).toBe("sso");
    expect(getAccountSetupMode({ hasSmtp: true, disableLoginForm: true })).toBe(
      "sso",
    );
  });
});
