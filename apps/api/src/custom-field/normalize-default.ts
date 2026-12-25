export function normalizeDefault(
  type: string,
  value: string | null | undefined,
) {
  if (!value?.trim()) return null;
  return type === "text" ? value : value.trim();
}
