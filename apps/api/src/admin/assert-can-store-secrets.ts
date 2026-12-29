import { ApiError } from "../errors/api-error";
import { resolveFileSecret } from "../utils/file-secret";

export function assertCanStoreSecrets() {
  if (resolveFileSecret("NOTIFICATION_SECRET_ENCRYPTION_KEY")?.trim()) return;
  throw new ApiError(409, {
    code: "ENCRYPTION_KEY_MISSING",
    message:
      "This server can't store passwords and keys yet. Ask whoever runs it to set NOTIFICATION_SECRET_ENCRYPTION_KEY.",
  });
}
