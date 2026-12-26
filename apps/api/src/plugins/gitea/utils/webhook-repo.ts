import { normalizeGiteaBaseUrl } from "../config";

export type GiteaWebhookRepository = {
  owner: { login?: string; username?: string };
  name: string;
  html_url: string;
};

export function baseUrlFromRepositoryHtmlUrl(htmlUrl: string): string {
  try {
    const u = new URL(htmlUrl);
    const segments = u.pathname.split("/").filter(Boolean);
    if (segments.length < 2) {
      return "";
    }

    const basePathSegments = segments.slice(0, -2);
    const basePath =
      basePathSegments.length > 0 ? `/${basePathSegments.join("/")}` : "";

    return normalizeGiteaBaseUrl(`${u.origin}${basePath}`);
  } catch {
    return "";
  }
}
