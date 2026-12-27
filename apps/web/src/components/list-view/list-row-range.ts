import { defaultRangeExtractor, type Range } from "@tanstack/react-virtual";

export function listRowRange(range: Range, keep: (number | undefined)[]) {
  const { startIndex, endIndex, count, overscan } = range;
  if (!count) return [];

  // Mount rows in small batches. Each new sortable registers a drop target,
  // so moving the window one row at a time makes scrolling expensive.
  const batch = Math.max(1, overscan);
  const indexes = new Set(
    // TanStack clamps an offscreen section to its nearest edge. Avoid
    // mounting an extra buffer in every section outside the viewport.
    startIndex === endIndex
      ? [startIndex]
      : defaultRangeExtractor({
          ...range,
          startIndex: Math.floor(startIndex / batch) * batch,
          endIndex: Math.ceil((endIndex + 1) / batch) * batch - 1,
        }),
  );

  // Tab can enter a section from either end. Keep the next and previous
  // rows reachable even after scrolling a focused control out of view.
  indexes.add(0);
  indexes.add(count - 1);
  for (const index of keep) {
    if (index === undefined) continue;
    indexes.add(index);
    if (index > 0) indexes.add(index - 1);
    if (index < count - 1) indexes.add(index + 1);
  }
  return [...indexes].sort((a, b) => a - b);
}
