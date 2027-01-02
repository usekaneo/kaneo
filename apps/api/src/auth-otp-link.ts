import type { Context } from "hono";
import { auth } from "./auth";
import {
  otpSignInLinkIdentifier,
  parseOtpSignInLinkPayload,
} from "./utils/otp-sign-in-link";

function clientPath(path: string): string {
  const base = (
    process.env.KANEO_CLIENT_URL || "http://localhost:5173"
  ).replace(/\/$/, "");
  return `${base}${path}`;
}

function redirectToSignIn(errorCode: string): Response {
  return new Response(null, {
    status: 302,
    headers: {
      location: `${clientPath("/auth/sign-in")}?error=${encodeURIComponent(errorCode)}`,
      "cache-control": "no-store",
    },
  });
}

async function signInErrorCode(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { code?: unknown };
    if (typeof body.code === "string" && body.code.length > 0) {
      return body.code;
    }
  } catch {
    return "INVALID_TOKEN";
  }
  return "INVALID_TOKEN";
}

export async function handleOtpLinkVerify(c: Context): Promise<Response> {
  const token = c.req.query("token");
  if (!token) return redirectToSignIn("INVALID_TOKEN");

  const { internalAdapter } = await auth.$context;
  const record = await internalAdapter.consumeVerificationValue(
    otpSignInLinkIdentifier(token),
  );
  const payload = record ? parseOtpSignInLinkPayload(record.value) : null;
  if (!payload) return redirectToSignIn("INVALID_TOKEN");

  const response = await auth.api.signInEmailOTP({
    body: { email: payload.email, otp: payload.otp },
    headers: new Headers(c.req.raw.headers),
    asResponse: true,
  });

  if (!response.ok) {
    return redirectToSignIn(await signInErrorCode(response));
  }

  const headers = new Headers();
  for (const cookie of response.headers.getSetCookie()) {
    headers.append("set-cookie", cookie);
  }
  headers.set("location", clientPath("/dashboard"));
  headers.set("cache-control", "no-store");
  return new Response(null, { status: 302, headers });
}
