import { Hono } from "hono";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";

const { consumeVerificationValue, signInEmailOTP } = vi.hoisted(() => ({
  consumeVerificationValue: vi.fn(),
  signInEmailOTP: vi.fn(),
}));

vi.mock("./auth", () => ({
  auth: {
    $context: Promise.resolve({
      internalAdapter: { consumeVerificationValue },
    }),
    api: { signInEmailOTP },
  },
}));

import { handleOtpLinkVerify } from "./auth-otp-link";

const app = new Hono();
app.get("/auth/otp-link/verify", handleOtpLinkVerify);

const originalClientUrl = process.env.KANEO_CLIENT_URL;

beforeEach(() => {
  process.env.KANEO_CLIENT_URL = "https://app.kaneo.test/";
  consumeVerificationValue.mockReset();
  signInEmailOTP.mockReset();
});

afterEach(() => {
  if (originalClientUrl === undefined) {
    delete process.env.KANEO_CLIENT_URL;
  } else {
    process.env.KANEO_CLIENT_URL = originalClientUrl;
  }
});

function storedLink(email = "maya@example.com", otp = "001234") {
  return {
    identifier: "sign-in-otp-link:token-1",
    value: JSON.stringify({ email, otp }),
    expiresAt: new Date(Date.now() + 60_000),
  };
}

function sessionResponse() {
  return new Response(JSON.stringify({ token: "session", user: {} }), {
    status: 200,
    headers: [
      ["content-type", "application/json"],
      ["set-cookie", "better-auth.session_token=signed; Path=/; HttpOnly"],
    ],
  });
}

describe("handleOtpLinkVerify", () => {
  it("consumes the one-time link and signs in with the stored code", async () => {
    consumeVerificationValue.mockResolvedValue(storedLink());
    signInEmailOTP.mockResolvedValue(sessionResponse());

    const response = await app.request("/auth/otp-link/verify?token=token-1");

    expect(consumeVerificationValue).toHaveBeenCalledExactlyOnceWith(
      "sign-in-otp-link:token-1",
    );
    expect(signInEmailOTP).toHaveBeenCalledExactlyOnceWith({
      body: { email: "maya@example.com", otp: "001234" },
      headers: expect.any(Headers),
      asResponse: true,
    });
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe(
      "https://app.kaneo.test/dashboard",
    );
    expect(response.headers.getSetCookie()).toEqual([
      "better-auth.session_token=signed; Path=/; HttpOnly",
    ]);
  });

  it("returns an invalid link error without calling sign-in again", async () => {
    const response = await app.request("/auth/otp-link/verify?token=token-1");
    expect(consumeVerificationValue).toHaveBeenCalledWith(
      "sign-in-otp-link:token-1",
    );
    expect(signInEmailOTP).not.toHaveBeenCalled();
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe(
      "https://app.kaneo.test/auth/sign-in?error=INVALID_TOKEN",
    );
  });

  it("rejects a missing token", async () => {
    const response = await app.request("/auth/otp-link/verify");
    expect(consumeVerificationValue).not.toHaveBeenCalled();
    expect(response.headers.get("location")).toBe(
      "https://app.kaneo.test/auth/sign-in?error=INVALID_TOKEN",
    );
  });

  it("rejects a malformed stored payload", async () => {
    consumeVerificationValue.mockResolvedValue({
      ...storedLink(),
      value: "{}",
    });
    const response = await app.request("/auth/otp-link/verify?token=token-1");
    expect(signInEmailOTP).not.toHaveBeenCalled();
    expect(response.headers.get("location")).toBe(
      "https://app.kaneo.test/auth/sign-in?error=INVALID_TOKEN",
    );
  });

  it("redirects with the sign-in error when the code was already used", async () => {
    consumeVerificationValue.mockResolvedValue(storedLink());
    signInEmailOTP.mockResolvedValue(
      new Response(JSON.stringify({ code: "INVALID_OTP" }), { status: 401 }),
    );

    const response = await app.request("/auth/otp-link/verify?token=token-1");
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe(
      "https://app.kaneo.test/auth/sign-in?error=INVALID_OTP",
    );
    expect(response.headers.getSetCookie()).toEqual([]);
  });
});
