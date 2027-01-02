import type { EmailSubject } from "../../../packages/email/src/brand";
import type { EmailResult } from "../../../packages/email/src/send-email";
import type { SmtpDelivery } from "../../../packages/email/src/smtp-delivery";
import type { SmtpVerification } from "../../../packages/email/src/verify-smtp-connection";

export { OTP_EXPIRY_SECONDS } from "../../../packages/email/src/otp-expiry";
export { getSmtpErrorDetails } from "../../../packages/email/src/smtp-error-details";

export async function sendMagicLinkEmail(
  _to: string,
  _subject: EmailSubject,
  _data: unknown,
): Promise<void> {
  return undefined;
}

export async function sendOtpEmail(
  _to: string,
  _subject: EmailSubject,
  _data: unknown,
): Promise<void> {
  return undefined;
}

export async function sendWorkspaceInvitationEmail(
  _to: string,
  _subject: EmailSubject,
  _data: unknown,
): Promise<EmailResult> {
  return { success: true };
}

export function isSmtpConfigured(): boolean {
  return false;
}

export async function sendPasswordResetEmail(
  _to: string,
  _subject: EmailSubject,
  _data: unknown,
): Promise<void> {
  return undefined;
}

export async function sendAccountPasswordEmail(
  _to: string,
  _subject: EmailSubject,
  _data: unknown,
): Promise<EmailResult> {
  return { success: true };
}

export async function sendEmailVerificationEmail(
  _to: string,
  _subject: EmailSubject,
  _data: unknown,
): Promise<EmailResult> {
  return { success: true };
}

export async function sendTestEmail(
  _to: string,
  _subject: EmailSubject,
  _data: unknown,
): Promise<EmailResult> {
  return { success: false, reason: "SMTP_NOT_CONFIGURED" };
}

export async function verifySmtpDelivery(
  _delivery: SmtpDelivery,
  _timeoutMs: number,
): Promise<Exclude<SmtpVerification, { status: "not_configured" }>> {
  return { status: "ok" };
}

export async function verifySmtpConnection(
  _timeoutMs: number,
): Promise<SmtpVerification> {
  return { status: "not_configured" };
}

export function setSavedSmtpResolver(
  _resolver: () => Promise<SmtpDelivery | null>,
): void {}

export function setBrandNameResolver(
  _resolver: () => Promise<string | null | undefined>,
): void {}
