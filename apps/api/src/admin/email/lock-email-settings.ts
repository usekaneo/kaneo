import { isSmtpConfigured } from "@kaneo/email";
import { ApiError } from "../../errors/api-error";
import { lockInstanceSettings } from "../../instance-settings/lock-instance-settings";
import { readStoredSettings } from "../../instance-settings/read-stored-settings";
import type { DbOrTx } from "../../project-access/db-or-tx";

// Both replacement and removal invalidate the test that verification relies on.
export async function lockEmailSettings(tx: DbOrTx) {
  await lockInstanceSettings(tx);
  if (
    !isSmtpConfigured() &&
    (await readStoredSettings(tx)).requireEmailVerification
  ) {
    throw new ApiError(409, {
      code: "EMAIL_VERIFICATION_REQUIRED",
      message: "Turn off required email verification first.",
    });
  }
}
