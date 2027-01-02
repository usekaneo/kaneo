import { randomBytes } from "node:crypto";

const IDENTIFIER_PREFIX = "sign-in-otp-link:";

export type OtpSignInLinkPayload = {
  email: string;
  otp: string;
};

export function createOtpSignInLinkToken(): string {
  return randomBytes(32).toString("base64url");
}

export function otpSignInLinkIdentifier(token: string): string {
  return `${IDENTIFIER_PREFIX}${token}`;
}

export function buildOtpSignInLink(baseURL: string, token: string): string {
  const base = baseURL.replace(/\/$/, "");
  return `${base}/otp-link/verify?token=${encodeURIComponent(token)}`;
}

export function serializeOtpSignInLinkPayload(
  email: string,
  otp: string,
): string {
  return JSON.stringify({ email, otp });
}

export function parseOtpSignInLinkPayload(
  value: string,
): OtpSignInLinkPayload | null {
  try {
    const parsed = JSON.parse(value) as {
      email?: unknown;
      otp?: unknown;
    };
    if (
      typeof parsed.email === "string" &&
      parsed.email.length > 0 &&
      typeof parsed.otp === "string" &&
      parsed.otp.length > 0
    ) {
      return { email: parsed.email, otp: parsed.otp };
    }
  } catch {
    return null;
  }
  return null;
}
