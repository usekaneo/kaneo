import { readSavedEmail, type SavedEmail } from "./read-saved-email";

// Other API instances pick up a change within this window; Redis stays optional.
const CACHE_MS = 5_000;

let cached: { expiresAt: number; value: Promise<SavedEmail | null> } | null =
  null;

export function getSavedEmail(): Promise<SavedEmail | null> {
  const now = Date.now();
  if (!cached || cached.expiresAt <= now) {
    const value = readSavedEmail();
    cached = { expiresAt: now + CACHE_MS, value };
    // Don't keep a failed read around.
    value.catch(() => {
      if (cached?.value === value) cached = null;
    });
  }
  return cached.value;
}

export function invalidateSavedEmail() {
  cached = null;
}
