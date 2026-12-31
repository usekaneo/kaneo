import { randomUUID } from "node:crypto";
import { isSmtpConfigured } from "@kaneo/email";
import db from "../../database";
import { instanceEmailTable } from "../../database/schema";
import { ApiError } from "../../errors/api-error";
import { invalidateSavedEmail } from "../../instance-email/get-saved-email";
import {
  INSTANCE_EMAIL_ID,
  readSavedEmail,
  type SavedEmail,
} from "../../instance-email/read-saved-email";
import { decryptSecret } from "../../notification-preferences/secrets";
import type { AdminAuditRequest } from "../audit/admin-audit-request";
import { recordAdminAction } from "../audit/record-admin-action";
import { assertMailServerWorks } from "../email/assert-mail-server-works";
import { emailLockedError } from "../email/email-locked-error";
import { encryptSmtpPassword } from "../email/encrypt-smtp-password";
import { lockEmailSettings } from "../email/lock-email-settings";
import { readEmailSettings } from "../email/read-email-settings";
import type { UpdateEmailInput } from "../email/schema";

/**
 * The saved password to reuse when none was entered. A different server or
 * username must not receive the password saved for another one.
 */
function keptPassword(input: UpdateEmailInput, current: SavedEmail | null) {
  if (input.username === null) return null;
  if (
    current?.passwordEncrypted &&
    current.host === input.host &&
    current.port === input.port &&
    current.username === input.username
  ) {
    return current.passwordEncrypted;
  }
  throw new ApiError(400, {
    code: "SMTP_PASSWORD_REQUIRED",
    message: "Enter the password for this mail server.",
  });
}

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
  const current = await readSavedEmail();
  const passwordEncrypted =
    input.password === undefined
      ? keptPassword(input, current)
      : encryptSmtpPassword(input.password);
  await assertMailServerWorks({
    ...input,
    password: input.password ?? decryptSecret(passwordEncrypted) ?? null,
  });

  await db.transaction(async (tx) => {
    // Check the revision under the same lock as other saves and deletions.
    // The network check above must never hold that lock.
    await lockEmailSettings(tx);
    if ((await readSavedEmail(tx))?.revision !== current?.revision) {
      throw new ApiError(409, {
        code: "SMTP_SETTINGS_CHANGED",
        message: "The mail server changed. Reload settings and try again.",
      });
    }
    const values = {
      host: input.host,
      port: input.port,
      secure: input.secure,
      username: input.username,
      passwordEncrypted,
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
