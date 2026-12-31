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
 * Read past the cache so disabling codes or removing SMTP immediately blocks
 * outstanding sign-in codes and magic links as well as new requests.
 */
export async function assertEmailSignInAvailable() {
  if (isSmtpConfigured()) return;
  const saved = await readSavedEmail();
  if (saved?.codeSignInEnabled) return;
  throw new APIError("FORBIDDEN", {
    code: "EMAIL_SIGN_IN_DISABLED",
    message: "Email code sign-in is turned off on this instance.",
  });
}
