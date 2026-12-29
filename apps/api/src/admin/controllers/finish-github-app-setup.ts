import db from "../../database";
import { instanceGithubAppTable } from "../../database/schema";
import { ApiError } from "../../errors/api-error";
import { invalidateSavedGithubApp } from "../../instance-github/get-saved-github-app";
import { isGithubAppSetByEnv } from "../../instance-github/is-github-app-set-by-env";
import { INSTANCE_GITHUB_APP_ID } from "../../instance-github/read-saved-github-app";
import { encryptPlaintext } from "../../notification-preferences/secrets";
import { assertCanStoreSecrets } from "../assert-can-store-secrets";
import type { AdminAuditRequest } from "../audit/admin-audit-request";
import { recordAdminAction } from "../audit/record-admin-action";
import { exchangeCode } from "../github-app/exchange-code";
import { readGithubAppSettings } from "../github-app/read-github-app-settings";
import type { FinishSetupInput } from "../github-app/schema";
import { takeSetupRequest } from "../github-app/setup-request";
import { settingLockedError } from "../setting-locked-error";

async function finishGithubAppSetup(
  { code, state }: FinishSetupInput,
  user: { id: string; sessionId: string },
  audit: AdminAuditRequest,
) {
  if (isGithubAppSetByEnv()) throw settingLockedError();
  assertCanStoreSecrets();
  if (!(await takeSetupRequest(state, user.sessionId))) {
    throw new ApiError(400, {
      code: "GITHUB_SETUP_EXPIRED",
      message: "This setup link was already used or has expired. Start again.",
    });
  }
  const app = await exchangeCode(code);

  await db.transaction(async (tx) => {
    const [saved] = await tx
      .insert(instanceGithubAppTable)
      .values({
        id: INSTANCE_GITHUB_APP_ID,
        appId: String(app.id),
        slug: app.slug,
        name: app.name,
        owner: app.owner.login,
        ownedByOrganization: app.owner.type === "Organization",
        clientId: app.client_id,
        clientSecretEncrypted: encryptPlaintext(app.client_secret),
        webhookSecretEncrypted: encryptPlaintext(app.webhook_secret),
        privateKeyEncrypted: encryptPlaintext(app.pem),
      })
      .onConflictDoNothing()
      .returning({ id: instanceGithubAppTable.id });
    if (!saved) {
      throw new ApiError(409, {
        code: "GITHUB_APP_EXISTS",
        message: "Another administrator already added a GitHub App.",
      });
    }
    await recordAdminAction(
      {
        ...audit,
        action: "instance.github_app_created",
        targetType: "instance",
        targetLabel: app.slug,
        metadata: { owner: app.owner.login },
      },
      tx,
    );
  });
  invalidateSavedGithubApp();
  return readGithubAppSettings(user.id);
}

export default finishGithubAppSetup;
