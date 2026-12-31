import type { ProjectWithTasks } from "@/types/project";

type Column = ProjectWithTasks["columns"][number];

// The API exposes the status slug as id. Only columnId identifies a physical
// column on legacy boards that have reused the same status.
export function columnKey(column: Column) {
  return column.columnId ?? column.id;
}

export function duplicateStatuses(columns: Column[]) {
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  for (const column of columns) {
    if (seen.has(column.slug)) duplicates.add(column.slug);
    seen.add(column.slug);
  }
  return duplicates;
}
