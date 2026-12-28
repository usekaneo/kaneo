import { isSmtpConfigured } from "@kaneo/email";
import { APIError } from "better-auth/api";
import { readSavedEmail } from "./read-saved-email";

const EMAIL_SIGN_IN_PATHS = new Set([
  "/sign-in/email-otp",
  "/sign-in/magic-link",
  "/magic-link/verify",
]);

export function isEmailSignInRequest(path: string, type: unknown) {
  return (
    EMAIL_SIGN_IN_PATHS.has(path) ||
    (path === "/email-otp/send-verification-otp" && type === "sign-in")
  );
}

/**
 * Refuse to send or accept sign-in codes and links while saved SMTP settings
 * are for other email only. Hiding the form is not enough: these endpoints can
 * also create accounts. Reads past the cache so turning codes off is immediate.
 */
export async function assertEmailSignInAvailable() {
  if (isSmtpConfigured()) return;
  const saved = await readSavedEmail();
  if (!saved || saved.codeSignInEnabled) return;
  throw new APIError("FORBIDDEN", {
    code: "EMAIL_SIGN_IN_DISABLED",
    message: "Email code sign-in is turned off on this instance.",
  });
}
