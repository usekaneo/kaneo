import type { ProjectWithTasks } from "@/types/project";

// Older public pages omit both identifiers. The same metadata may be repeated
// on every task page, while distinct workflow columns can share a slug.
export function boardColumnKeys(columns: ProjectWithTasks["columns"]) {
  const counts = new Map<string, number>();
  return columns.map((column) => {
    if (column.columnId) return column.columnId;
    if (column.pageKey) return column.pageKey;
    const key = JSON.stringify([
      column.slug,
      column.position,
      column.name,
      column.icon,
      column.isFinal,
    ]);
    const occurrence = counts.get(key) ?? 0;
    counts.set(key, occurrence + 1);
    return key + ":" + occurrence;
  });
}
