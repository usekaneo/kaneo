import { and, eq } from "drizzle-orm";
import db from "../../database";
import {
  instanceGithubAppTable,
  integrationTable,
} from "../../database/schema";
import { invalidateSavedGithubApp } from "../../instance-github/get-saved-github-app";
import { isGithubAppSetByEnv } from "../../instance-github/is-github-app-set-by-env";
import type { AdminAuditRequest } from "../audit/admin-audit-request";
import { recordAdminAction } from "../audit/record-admin-action";
import { appChangedError } from "../github-app/app-changed-error";
import { readGithubAppSettings } from "../github-app/read-github-app-settings";

/**
 * Connected projects keep their connection and task links but stop syncing.
 * Marking them inactive lets people reconnect the same repository through a new
 * App, because each installation belongs to one App.
 */
async function deleteGithubApp(
  appId: string,
  userId: string,
  audit: AdminAuditRequest,
) {
  await db.transaction(async (tx) => {
    const [removed] = await tx
      .delete(instanceGithubAppTable)
      .where(eq(instanceGithubAppTable.appId, appId))
      .returning({ slug: instanceGithubAppTable.slug });
    if (!removed) throw appChangedError();
    // An App from the environment keeps these projects syncing.
    if (!isGithubAppSetByEnv()) {
      await tx
        .update(integrationTable)
        .set({ isActive: false })
        .where(
          and(
            eq(integrationTable.type, "github"),
            eq(integrationTable.isActive, true),
          ),
        );
    }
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
