import { eq } from "drizzle-orm";
import db from "../../database";
import { instanceGithubAppTable } from "../../database/schema";
import { invalidateSavedGithubApp } from "../../instance-github/get-saved-github-app";
import { INSTANCE_GITHUB_APP_ID } from "../../instance-github/read-saved-github-app";
import type { AdminAuditRequest } from "../audit/admin-audit-request";
import { recordAdminAction } from "../audit/record-admin-action";
import { readGithubAppSettings } from "../github-app/read-github-app-settings";

/** Connected projects keep their task links but stop syncing. */
async function deleteGithubApp(userId: string, audit: AdminAuditRequest) {
  await db.transaction(async (tx) => {
    const [removed] = await tx
      .delete(instanceGithubAppTable)
      .where(eq(instanceGithubAppTable.id, INSTANCE_GITHUB_APP_ID))
      .returning({ slug: instanceGithubAppTable.slug });
    if (!removed) return;
    await recordAdminAction(
      {
        ...audit,
        action: "instance.github_app_removed",
        targetType: "instance",
        targetLabel: removed.slug,
      },
      tx,
    );
  });
  invalidateSavedGithubApp();
  return readGithubAppSettings(userId);
}

export default deleteGithubApp;
