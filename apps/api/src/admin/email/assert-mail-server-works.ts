import { type SmtpDelivery, verifySmtpDelivery } from "@kaneo/email";
import { ApiError } from "../../errors/api-error";
import { SmtpAddressError } from "../../instance-email/resolve-smtp-address";
import { toSmtpDelivery } from "../../instance-email/to-smtp-delivery";

const TIMEOUT_MS = 10_000;

const ADDRESS_ERRORS = {
  not_public: {
    code: "SMTP_HOST_NOT_PUBLIC",
    message: "The SMTP host must be a public address.",
  },
  not_found: {
    code: "SMTP_HOST_NOT_FOUND",
    message: "The SMTP host could not be found.",
  },
};

/**
 * Connect and sign in before saving, so a mistake never replaces a working
 * mail server. People without a password rely on it to get back in.
 */
export async function assertMailServerWorks(
  server: Parameters<typeof toSmtpDelivery>[0],
) {
  let delivery: SmtpDelivery;
  try {
    delivery = await toSmtpDelivery(server);
  } catch (error) {
    if (!(error instanceof SmtpAddressError)) throw error;
    throw new ApiError(400, ADDRESS_ERRORS[error.reason]);
  }
  const result = await verifySmtpDelivery(delivery, TIMEOUT_MS);
  if (result.status === "ok") return;
  const reason = [result.code, result.responseCode].filter(Boolean).join(" ");
  throw new ApiError(400, {
    code: "SMTP_CONNECTION_FAILED",
    message: `Kaneo couldn't connect and sign in to this mail server (${reason}). Nothing was saved.`,
  });
}
