import { randomUUID } from "node:crypto";
import { isSmtpConfigured } from "@kaneo/email";
import db from "../../database";
import { instanceEmailTable } from "../../database/schema";
import { ApiError } from "../../errors/api-error";
import { invalidateSavedEmail } from "../../instance-email/get-saved-email";
import {
  INSTANCE_EMAIL_ID,
  readSavedEmail,
} from "../../instance-email/read-saved-email";
import type { AdminAuditRequest } from "../audit/admin-audit-request";
import { recordAdminAction } from "../audit/record-admin-action";
import { assertSmtpHostAllowed } from "../email/assert-smtp-host-allowed";
import { emailLockedError } from "../email/email-locked-error";
import { encryptSmtpPassword } from "../email/encrypt-smtp-password";
import { readEmailSettings } from "../email/read-email-settings";
import type { UpdateEmailInput } from "../email/schema";

/**
 * Save SMTP settings. Every save needs a new test email before sign-in codes
 * can be on, so a mistake here can't lock people out.
 */
async function updateEmailSettings(
  input: UpdateEmailInput,
  audit: AdminAuditRequest,
) {
  if (isSmtpConfigured()) throw emailLockedError();
  if (input.password !== undefined && input.username === null) {
    throw new ApiError(400, {
      code: "SMTP_USERNAME_REQUIRED",
      message: "Enter the username for this password.",
    });
  }
  await assertSmtpHostAllowed(input.host);
  const newPassword =
    input.password === undefined ? null : encryptSmtpPassword(input.password);

  await db.transaction(async (tx) => {
    const current = await readSavedEmail(tx);
    const sameAccount =
      current !== null &&
      current.host === input.host &&
      current.port === input.port &&
      current.username === input.username;
    // Otherwise a new host would receive the password saved for the old one.
    if (input.username !== null && !newPassword && !sameAccount) {
      throw new ApiError(400, {
        code: "SMTP_PASSWORD_REQUIRED",
        message: "Enter the password for this mail server.",
      });
    }

    const values = {
      host: input.host,
      port: input.port,
      secure: input.secure,
      username: input.username,
      passwordEncrypted:
        newPassword ?? (input.username ? current?.passwordEncrypted : null),
      fromAddress: input.from,
      revision: randomUUID(),
      testedAt: null,
      codeSignInEnabled: false,
    };
    await tx
      .insert(instanceEmailTable)
      .values({ id: INSTANCE_EMAIL_ID, ...values })
      .onConflictDoUpdate({ target: instanceEmailTable.id, set: values });
    await recordAdminAction(
      {
        ...audit,
        action: "instance.email_updated",
        targetType: "instance",
        targetLabel: input.host,
        metadata: {
          from: current && { host: current.host, sender: current.fromAddress },
          to: { host: input.host, sender: input.from },
        },
      },
      tx,
    );
  });
  invalidateSavedEmail();
  return readEmailSettings();
}

export default updateEmailSettings;
