const PATHS = new Set([
  "/sign-in/social",
  "/link-social",
  "/callback/:id",
  "/get-access-token",
  "/refresh-token",
  "/account-info",
]);

/** Requests in which better-auth reads social provider credentials. */
export function isSocialProviderRequest(path: string) {
  return PATHS.has(path);
}
