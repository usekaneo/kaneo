/** Keep the API's order for ties and never sort cached arrays in place. */
export function inPositionOrder<T extends { position?: number | null }>(
  items: readonly T[],
): T[] {
  return [...items].sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
}
