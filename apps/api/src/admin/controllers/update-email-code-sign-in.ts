import { isSmtpConfigured } from "@kaneo/email";
import { and, eq, isNotNull } from "drizzle-orm";
import db from "../../database";
import { instanceEmailTable } from "../../database/schema";
import { ApiError } from "../../errors/api-error";
import { invalidateSavedEmail } from "../../instance-email/get-saved-email";
import { isCodeSignInDisabledByEnv } from "../../instance-email/is-code-sign-in-disabled-by-env";
import { INSTANCE_EMAIL_ID } from "../../instance-email/read-saved-email";
import type { AdminAuditRequest } from "../audit/admin-audit-request";
import { recordAdminAction } from "../audit/record-admin-action";
import { emailLockedError } from "../email/email-locked-error";
import { readEmailSettings } from "../email/read-email-settings";

async function updateEmailCodeSignIn(
  enabled: boolean,
  audit: AdminAuditRequest,
) {
  if (isSmtpConfigured() || isCodeSignInDisabledByEnv()) {
    throw emailLockedError();
  }
  await db.transaction(async (tx) => {
    const [updated] = await tx
      .update(instanceEmailTable)
      .set({ codeSignInEnabled: enabled })
      .where(
        and(
          eq(instanceEmailTable.id, INSTANCE_EMAIL_ID),
          enabled ? isNotNull(instanceEmailTable.testedAt) : undefined,
        ),
      )
      .returning({ id: instanceEmailTable.id });
    if (!updated) {
      throw new ApiError(409, {
        code: "SMTP_TEST_REQUIRED",
        message: "Send a test email with the saved settings first.",
      });
    }
    await recordAdminAction(
      {
        ...audit,
        action: "instance.email_code_sign_in_updated",
        targetType: "instance",
        metadata: { enabled },
      },
      tx,
    );
  });
  invalidateSavedEmail();
  return readEmailSettings();
}

export default updateEmailCodeSignIn;
