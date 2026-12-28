import { ApiError } from "../../errors/api-error";
import { encryptPlaintext } from "../../notification-preferences/secrets";
import { resolveFileSecret } from "../../utils/file-secret";

export function encryptSmtpPassword(password: string) {
  if (!resolveFileSecret("NOTIFICATION_SECRET_ENCRYPTION_KEY")?.trim()) {
    throw new ApiError(409, {
      code: "ENCRYPTION_KEY_MISSING",
      message:
        "This server can't store passwords yet. Ask whoever runs it to set NOTIFICATION_SECRET_ENCRYPTION_KEY.",
    });
  }
  return encryptPlaintext(password);
}
