import { normalizeGiteaBaseUrl } from "../../plugins/gitea/config";

/** Reads a stored token and its destination, or null when unusable. */
export function readSavedCredential(saved: string) {
  try {
    const config = JSON.parse(saved) as {
      accessToken?: unknown;
      baseUrl?: unknown;
    };
    return {
      accessToken:
        typeof config.accessToken === "string" && config.accessToken.trim()
          ? config.accessToken
          : undefined,
      baseUrl:
        typeof config.baseUrl === "string"
          ? normalizeGiteaBaseUrl(config.baseUrl)
          : undefined,
    };
  } catch {
    return null;
  }
}
