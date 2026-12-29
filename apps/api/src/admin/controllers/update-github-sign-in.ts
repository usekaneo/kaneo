import { eq } from "drizzle-orm";
import db from "../../database";
import { instanceGithubAppTable } from "../../database/schema";
import { ApiError } from "../../errors/api-error";
import { invalidateSavedGithubApp } from "../../instance-github/get-saved-github-app";
import { isGithubAppSetByEnv } from "../../instance-github/is-github-app-set-by-env";
import { readSavedGithubApp } from "../../instance-github/read-saved-github-app";
import { isGithubSsoConfigured } from "../../utils/github-sso-env";
import type { AdminAuditRequest } from "../audit/admin-audit-request";
import { recordAdminAction } from "../audit/record-admin-action";
import { appChangedError } from "../github-app/app-changed-error";
import { hasLinkedCurrentApp } from "../github-app/has-linked-current-app";
import { readGithubAppSettings } from "../github-app/read-github-app-settings";
import { settingLockedError } from "../setting-locked-error";

async function updateGithubSignIn(
  { appId, enabled }: { appId: string; enabled: boolean },
  userId: string,
  audit: AdminAuditRequest,
) {
  if (isGithubSsoConfigured() || isGithubAppSetByEnv()) {
    throw settingLockedError();
  }
  const app = await readSavedGithubApp();
  if (app && app.appId !== appId) throw appChangedError();
  if (!app || (enabled && !(await hasLinkedCurrentApp(userId, app)))) {
    throw new ApiError(409, {
      code: "GITHUB_LINK_REQUIRED",
      message: "Link your own GitHub account with this App first.",
    });
  }
  await db.transaction(async (tx) => {
    // Match the App that was checked, in case it was just replaced.
    const [updated] = await tx
      .update(instanceGithubAppTable)
      .set({ signInEnabled: enabled })
      .where(eq(instanceGithubAppTable.appId, appId))
      .returning({ id: instanceGithubAppTable.id });
    if (!updated) throw appChangedError();
    await recordAdminAction(
      {
        ...audit,
        action: "instance.github_sign_in_updated",
        targetType: "instance",
        metadata: { enabled },
      },
      tx,
    );
  });
  invalidateSavedGithubApp();
  return readGithubAppSettings(userId);
}

export default updateGithubSignIn;
