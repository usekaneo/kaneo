import { describe, expect, it } from "vite-plus/test";
import {
  buildOtpSignInLink,
  createOtpSignInLinkToken,
  otpSignInLinkIdentifier,
  parseOtpSignInLinkPayload,
  serializeOtpSignInLinkPayload,
} from "./otp-sign-in-link";

describe("otp sign-in link", () => {
  it("creates a random URL-safe token", () => {
    const token = createOtpSignInLinkToken();
    expect(token).toMatch(/^[A-Za-z0-9_-]{40,}$/);
    expect(createOtpSignInLinkToken()).not.toBe(token);
  });

  it("builds the verify link under the auth base URL", () => {
    expect(buildOtpSignInLink("https://kaneo.example/api/auth/", "a_b-C")).toBe(
      "https://kaneo.example/api/auth/otp-link/verify?token=a_b-C",
    );
  });

  it("round-trips the email and code stored for a link", () => {
    const value = serializeOtpSignInLinkPayload("maya@example.com", "001234");
    expect(parseOtpSignInLinkPayload(value)).toEqual({
      email: "maya@example.com",
      otp: "001234",
    });
    expect(otpSignInLinkIdentifier("tok")).toBe("sign-in-otp-link:tok");
  });

  it.each([
    "",
    "not json",
    "{}",
    JSON.stringify({ email: "maya@example.com" }),
    JSON.stringify({ email: "", otp: "001234" }),
    JSON.stringify({ email: "maya@example.com", otp: 123456 }),
  ])("rejects a malformed link payload: %s", (value) => {
    expect(parseOtpSignInLinkPayload(value)).toBeNull();
  });
});
