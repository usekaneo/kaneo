import { isSmtpConfigured } from "@kaneo/email";
import { eq } from "drizzle-orm";
import db from "../../database";
import { instanceEmailTable } from "../../database/schema";
import { ApiError } from "../../errors/api-error";
import { invalidateSavedEmail } from "../../instance-email/get-saved-email";
import { INSTANCE_EMAIL_ID } from "../../instance-email/read-saved-email";
import { lockInstanceSettings } from "../../instance-settings/lock-instance-settings";
import { readStoredSettings } from "../../instance-settings/read-stored-settings";
import type { AdminAuditRequest } from "../audit/admin-audit-request";
import { recordAdminAction } from "../audit/record-admin-action";
import { readEmailSettings } from "../email/read-email-settings";

/** Allowed while the environment sets SMTP, to clear settings not in use. */
async function deleteEmailSettings(audit: AdminAuditRequest) {
  await db.transaction(async (tx) => {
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
    const [removed] = await tx
      .delete(instanceEmailTable)
      .where(eq(instanceEmailTable.id, INSTANCE_EMAIL_ID))
      .returning({ host: instanceEmailTable.host });
    if (!removed) return;
    await recordAdminAction(
      {
        ...audit,
        action: "instance.email_removed",
        targetType: "instance",
        targetLabel: removed.host,
      },
      tx,
    );
  });
  invalidateSavedEmail();
  return readEmailSettings();
}

export default deleteEmailSettings;
