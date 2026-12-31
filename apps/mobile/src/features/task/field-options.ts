import type { Json } from "@/lib/api/types";

/** Options and multiselect values can arrive as arrays or JSON-encoded arrays. */
export function fieldOptions(value: Json | undefined): string[] {
  let parsed: unknown = value;
  while (typeof parsed === "string") {
    try {
      parsed = JSON.parse(parsed);
    } catch {
      return [];
    }
  }
  return Array.isArray(parsed)
    ? parsed.filter((option) => typeof option === "string")
    : [];
}
