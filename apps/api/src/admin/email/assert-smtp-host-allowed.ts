import { ApiError } from "../../errors/api-error";
import {
  resolveSmtpAddress,
  SmtpAddressError,
} from "../../instance-email/resolve-smtp-address";

export async function assertSmtpHostAllowed(host: string) {
  try {
    await resolveSmtpAddress(host);
  } catch (error) {
    if (!(error instanceof SmtpAddressError)) throw error;
    throw error.reason === "not_public"
      ? new ApiError(400, {
          code: "SMTP_HOST_NOT_PUBLIC",
          message: "The SMTP host must be a public address.",
        })
      : new ApiError(400, {
          code: "SMTP_HOST_NOT_FOUND",
          message: "The SMTP host could not be found.",
        });
  }
}
