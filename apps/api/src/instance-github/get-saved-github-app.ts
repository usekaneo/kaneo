import { isGithubAppSetByEnv } from "./is-github-app-set-by-env";
import {
  readSavedGithubApp,
  type SavedGithubApp,
} from "./read-saved-github-app";

// Other API instances pick up a change within this window; Redis stays optional.
const CACHE_MS = 5_000;

let cached: {
  expiresAt: number;
  value: Promise<SavedGithubApp | null>;
} | null = null;

/** The App an administrator created, or null while the environment sets one. */
export async function getSavedGithubApp({
  fresh = false,
} = {}): Promise<SavedGithubApp | null> {
  if (isGithubAppSetByEnv()) return null;
  const now = Date.now();
  if (fresh || !cached || cached.expiresAt <= now) {
    const value = readSavedGithubApp();
    cached = { expiresAt: now + CACHE_MS, value };
    // Don't keep a failed read around.
    value.catch(() => {
      if (cached?.value === value) cached = null;
    });
  }
  return cached?.value ?? null;
}

export function invalidateSavedGithubApp() {
  cached = null;
}
