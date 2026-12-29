const SETUP_RETURN_PATH = "/dashboard/settings/admin/github-app";

type SetupReturn = { code?: string; state?: string };

/**
 * GitHub returns with a one-time code in the address. Take it out before
 * anything else runs, so it never reaches telemetry, history, or a Referer.
 */
function takeFromAddress(): SetupReturn {
  if (window.location.pathname !== SETUP_RETURN_PATH) return {};
  const query = new URLSearchParams(window.location.search);
  window.history.replaceState(null, "", SETUP_RETURN_PATH);
  return {
    code: query.get("code") ?? undefined,
    state: query.get("state") ?? undefined,
  };
}

/** The browser keeps the first address in its navigation timing. */
export const loadedAsSetupReturn =
  window.location.pathname === SETUP_RETURN_PATH;

export const setupReturn = takeFromAddress();
