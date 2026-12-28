import * as nodemailer from "nodemailer";
import { loadSmtpDelivery } from "./smtp-delivery";
import { getSmtpErrorDetails } from "./smtp-error-details";

export type SmtpVerification =
  | { status: "not_configured" }
  | { status: "ok" }
  | { status: "failed"; code: string; responseCode?: number };

/**
 * Open a connection to the SMTP server, authenticate if credentials are set,
 * and close it again without sending anything. Every phase is bounded by
 * `timeoutMs` so a dead relay can't hold the caller. Failures only report the
 * nodemailer error category and SMTP status, never the server's message.
 */
export async function verifySmtpConnection(
  timeoutMs: number,
  env: Record<string, string | undefined> = process.env,
): Promise<SmtpVerification> {
  let transport: nodemailer.Transporter | undefined;
  try {
    const delivery = await loadSmtpDelivery(env);
    if (!delivery) return { status: "not_configured" };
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
