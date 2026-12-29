import { ApiError } from "../../errors/api-error";
import { isGithubAppSetByEnv } from "../../instance-github/is-github-app-set-by-env";
import { readSavedGithubApp } from "../../instance-github/read-saved-github-app";
import { settingLockedError } from "../setting-locked-error";
import { assertCanStoreSecrets } from "../assert-can-store-secrets";
import { buildManifest } from "../github-app/build-manifest";
import { publicUrls } from "../github-app/public-urls";
import type { StartSetupInput } from "../github-app/schema";
import { createSetupRequest } from "../github-app/setup-request";

async function startGithubAppSetup(input: StartSetupInput, sessionId: string) {
  if (isGithubAppSetByEnv()) throw settingLockedError();
  assertCanStoreSecrets();
  if (await readSavedGithubApp()) {
    throw new ApiError(409, {
      code: "GITHUB_APP_EXISTS",
      message: "Remove the current GitHub App first.",
    });
  }
  const urls = publicUrls();
  if (!urls) {
    throw new ApiError(409, {
      code: "PUBLIC_URL_REQUIRED",
      message: "GitHub can't reach this instance. It needs a public address.",
    });
  }
  const state = await createSetupRequest(sessionId);
  const owner = input.organization
    ? `organizations/${input.organization}/settings`
    : "settings";
  return {
    url: `https://github.com/${owner}/apps/new?state=${state}`,
    manifest: JSON.stringify(buildManifest(urls, input.allowOtherAccounts)),
  };
}

export default startGithubAppSetup;
