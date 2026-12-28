import { isSmtpConfigured } from "@kaneo/email";
import { getSavedEmail } from "./get-saved-email";

export type EmailStatus = {
  configured: boolean;
  /**
   * False only while saved SMTP settings are in use and an administrator has
   * not turned on sign-in codes. Environment flags apply on top of this.
   */
  codeSignIn: boolean;
};

export async function getEmailStatus(): Promise<EmailStatus> {
  if (isSmtpConfigured()) return { configured: true, codeSignIn: true };
  const saved = await getSavedEmail();
  return {
    configured: saved !== null,
    codeSignIn: saved?.codeSignInEnabled ?? true,
  };
}
