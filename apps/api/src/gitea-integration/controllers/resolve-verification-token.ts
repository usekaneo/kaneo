import { HTTPException } from "hono/http-exception";
import { listRepositoryIntegrations } from "../../integrations/repositories/list-repository-integrations";
import {
  giteaRepositoryKey,
  savedRepositoryKey,
} from "../../integrations/repositories/repository-key";
import { normalizeGiteaBaseUrl } from "../../plugins/gitea/config";
import { readSavedCredential } from "../utils/read-saved-credential";

export async function resolveVerificationToken(input: {
  projectId: string;
  baseUrl: string;
  accessToken?: string;
  repositoryOwner?: string;
  repositoryName?: string;
}) {
  let baseUrl: string;
  try {
    baseUrl = normalizeGiteaBaseUrl(input.baseUrl);
  } catch {
    throw new HTTPException(400, {
      message:
        "Enter a valid HTTP or HTTPS Gitea URL without credentials, a query, or a fragment.",
    });
  }
  if (input.accessToken?.trim()) return input.accessToken.trim();
  const connected = await listRepositoryIntegrations(input.projectId, "gitea");
  const key = giteaRepositoryKey(input);
  const sameRepository = connected.find(
    (row) => savedRepositoryKey(row.config, giteaRepositoryKey) === key,
  );
  const credentials = (
    sameRepository ? [sameRepository, ...connected] : connected
  ).map((row) => readSavedCredential(row.config));
  // Never forward a stored credential to an edited destination.
  const match = credentials.find(
    (saved) => saved?.accessToken && saved.baseUrl === baseUrl,
  );
  if (match?.accessToken) return match.accessToken;
  throw new HTTPException(400, {
    message: credentials.includes(null)
      ? "Invalid saved Gitea configuration. Reconnect the integration."
      : "Enter a personal access token to verify this Gitea instance.",
  });
}
