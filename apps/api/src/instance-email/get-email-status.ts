import { isSmtpConfigured } from "@kaneo/email";
import { getSavedEmail } from "./get-saved-email";

export type EmailStatus = {
  configured: boolean;
  /**
   * False only while saved SMTP settings are in use and an administrator has
   * not turned on sign-in codes. Environment flags apply on top of this.
   */
  codeSignIn: boolean;
  /**
   * Whether to offer passwords next to codes. An administrator who set up email
   * in the app may have no other way back in when the mail server fails.
   */
  passwordFallback: boolean;
};

export async function getEmailStatus(): Promise<EmailStatus> {
  if (isSmtpConfigured()) {
    return { configured: true, codeSignIn: true, passwordFallback: false };
  }
  const saved = await getSavedEmail();
  return {
    configured: saved !== null,
    codeSignIn: saved?.codeSignInEnabled ?? true,
    passwordFallback: saved?.codeSignInEnabled ?? false,
  };
}
