import { eq } from "drizzle-orm";
import db from "../../database";
import { instanceEmailTable } from "../../database/schema";
import { invalidateSavedEmail } from "../../instance-email/get-saved-email";
import { INSTANCE_EMAIL_ID } from "../../instance-email/read-saved-email";
import type { AdminAuditRequest } from "../audit/admin-audit-request";
import { recordAdminAction } from "../audit/record-admin-action";
import { lockEmailSettings } from "../email/lock-email-settings";
import { readEmailSettings } from "../email/read-email-settings";

/** Allowed while the environment sets SMTP, to clear settings not in use. */
async function deleteEmailSettings(audit: AdminAuditRequest) {
  await db.transaction(async (tx) => {
    await lockEmailSettings(tx);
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
