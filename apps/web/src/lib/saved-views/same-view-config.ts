import type { SavedViewConfig } from "@/fetchers/saved-view";

/** Lists are selections and objects are lookups, so order never matters. */
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return [...value].sort();
  if (value && typeof value === "object") {
    return Object.entries(value)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([key, item]) => [key, canonical(item)]);
  }
  return value;
}

export function sameViewConfig(a: SavedViewConfig, b: SavedViewConfig) {
  return JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
}
