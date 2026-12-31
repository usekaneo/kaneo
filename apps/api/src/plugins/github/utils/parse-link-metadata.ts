// Old or truncated rows may hold invalid JSON, primitives or arrays.
// Do not log the row or parser error, which may contain private task text.
export function parseLinkMetadata<T extends object = Record<string, unknown>>(
  raw: string | null | undefined,
  context: { externalLinkId: string; source: string },
): Partial<T> {
  if (!raw) {
    return {};
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(raw);
  } catch {
    console.warn("Failed to parse external link metadata", context);
    return {};
  }

  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    console.warn("Ignoring external link metadata that is not an object", {
      ...context,
      metadataType: parsed === null ? "null" : typeof parsed,
    });

    return {};
  }

  return parsed as Partial<T>;
}
