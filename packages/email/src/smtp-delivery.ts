import type SMTPTransport from "nodemailer/lib/smtp-transport";
import { getSmtpTransportOptions, isSmtpConfigured } from "./smtp-config";

export type SmtpDelivery = {
  from: string;
  transport: SMTPTransport.Options;
};

let resolveSaved: () => Promise<SmtpDelivery | null> = async () => null;

/** Let the API supply SMTP settings saved by an administrator. */
export function setSavedSmtpResolver(
  resolver: () => Promise<SmtpDelivery | null>,
) {
  resolveSaved = resolver;
}

export function loadSavedSmtpDelivery() {
  return resolveSaved();
}

/**
 * The current SMTP settings, for tests and status checks. The environment wins
 * over saved settings.
 */
export async function loadSmtpDelivery(
  env: Record<string, string | undefined> = process.env,
): Promise<SmtpDelivery | null> {
  if (!isSmtpConfigured(env)) return resolveSaved();
  return { from: env.SMTP_FROM ?? "", transport: getSmtpTransportOptions(env) };
}
