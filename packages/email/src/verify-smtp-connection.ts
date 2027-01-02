import * as nodemailer from "nodemailer";
import { loadSmtpDelivery, type SmtpDelivery } from "./smtp-delivery";
import { getSmtpErrorDetails } from "./smtp-error-details";

export type SmtpVerification =
  | { status: "not_configured" }
  | { status: "ok" }
  | { status: "failed"; code: string; responseCode?: number };

type SmtpCheck = Exclude<SmtpVerification, { status: "not_configured" }>;

/**
 * Open a connection to the SMTP server, authenticate if credentials are set,
 * and close it again without sending anything. Every phase is bounded by
 * `timeoutMs` so a dead relay can't hold the caller. Failures only report the
 * nodemailer error category and SMTP status, never the server's message.
 */
export async function verifySmtpDelivery(
  delivery: SmtpDelivery,
  timeoutMs: number,
): Promise<SmtpCheck> {
  let transport: nodemailer.Transporter | undefined;
  try {
    transport = nodemailer.createTransport({
      ...delivery.transport,
      connectionTimeout: timeoutMs,
      greetingTimeout: timeoutMs,
      socketTimeout: timeoutMs,
    });
    await transport.verify();
    return { status: "ok" };
  } catch (error) {
    return { status: "failed", ...getSmtpErrorDetails(error) };
  } finally {
    transport?.close();
  }
}

/** Checks the SMTP settings in use. */
export async function verifySmtpConnection(
  timeoutMs: number,
  env: Record<string, string | undefined> = process.env,
): Promise<SmtpVerification> {
  try {
    const delivery = await loadSmtpDelivery(env);
    if (!delivery) return { status: "not_configured" };
    return await verifySmtpDelivery(delivery, timeoutMs);
  } catch (error) {
    return { status: "failed", ...getSmtpErrorDetails(error) };
  }
}
