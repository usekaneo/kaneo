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

/** The SMTP settings to send with. The environment wins over saved settings. */
export async function loadSmtpDelivery(
  env: Record<string, string | undefined> = process.env,
): Promise<SmtpDelivery | null> {
  if (isSmtpConfigured(env)) {
    return {
      from: env.SMTP_FROM ?? "",
      transport: getSmtpTransportOptions(env),
    };
  }
  return resolveSaved();
}
