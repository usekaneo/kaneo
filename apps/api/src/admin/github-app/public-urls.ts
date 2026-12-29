import { isDisallowedAddress } from "../../utils/assert-public-destination";
import { normalizeApiServerUrl } from "../../utils/openapi-spec";

/** Addresses GitHub needs, or null when it can't reach this instance. */
export function publicUrls() {
  const client = URL.parse(process.env.KANEO_CLIENT_URL ?? "");
  const api = URL.parse(normalizeApiServerUrl(process.env.KANEO_API_URL ?? ""));
  if (!client || !api) return null;
  for (const { hostname } of [client, api]) {
    if (!hostname.includes(".") || isDisallowedAddress(hostname)) return null;
  }
  const clientBase = client.href.replace(/\/$/, "");
  const apiBase = api.href.replace(/\/$/, "");
  return {
    host: client.hostname,
    home: clientBase,
    setupReturn: `${clientBase}/dashboard/settings/admin/github-app`,
    webhook: `${apiBase}/github-integration/webhook`,
    accountCallback: `${api.origin}/api/auth/callback/github`,
  };
}
