import { isSecureServerUrl } from "./secure-server-url";

/** Return a URL built from the trusted instance, never from a WebView-supplied host. */
export function instanceAssetUrl(
  uri: string,
  serverUrl: string,
): string | null {
  if (!isSecureServerUrl(serverUrl) || !isSecureServerUrl(uri)) return null;
  if (/[\s\\?#\p{Cc}]/u.test(uri + serverUrl)) return null;
  try {
    const server = new URL(serverUrl);
    const asset = new URL(uri);
    if (
      server.username ||
      server.password ||
      asset.username ||
      asset.password ||
      asset.origin !== server.origin
    )
      return null;
    const prefix = server.pathname.replace(/\/+$/, "") + "/api/asset/";
    if (!asset.pathname.startsWith(prefix)) return null;
    const id = asset.pathname.slice(prefix.length);
    if (!/^[a-zA-Z0-9_-]+$/.test(id)) return null;
    return server.origin + prefix + id;
  } catch {
    return null;
  }
}
