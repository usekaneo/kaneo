import { APIError } from "better-auth/api";
import { getEmailStatus } from "./get-email-status";

/**
 * Refuse to send sign-in codes and links while saved SMTP settings are for
 * other email only. Hiding the form is not enough: these endpoints can also
 * create accounts.
 */
export async function assertEmailSignInAvailable() {
  if ((await getEmailStatus()).codeSignIn) return;
  throw new APIError("FORBIDDEN", {
    code: "EMAIL_SIGN_IN_DISABLED",
    message: "Email code sign-in is turned off on this instance.",
  });
}
