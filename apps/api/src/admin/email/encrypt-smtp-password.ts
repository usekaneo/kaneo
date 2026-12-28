import { ApiError } from "../../errors/api-error";
import { encryptSecret } from "../../notification-preferences/secrets";
import { resolveFileSecret } from "../../utils/file-secret";

export function encryptSmtpPassword(password: string) {
  if (!resolveFileSecret("NOTIFICATION_SECRET_ENCRYPTION_KEY")?.trim()) {
    throw new ApiError(409, {
      code: "ENCRYPTION_KEY_MISSING",
      message:
        "Set NOTIFICATION_SECRET_ENCRYPTION_KEY to save an SMTP password.",
    });
  }
  return encryptSecret(password) ?? null;
}
