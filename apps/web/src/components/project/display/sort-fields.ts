import type { SortConfig, SortField } from "@/lib/sort-tasks";

export const SORT_FIELDS: SortField[] = [
  "position",
  "createdAt",
  "updatedAt",
  "priority",
  "startDate",
  "dueDate",
  "title",
  "number",
];

export const MANUAL_SORT: SortConfig = { field: "position", direction: "asc" };

export function nextSortForField(field: SortField): SortConfig {
  if (field === "position") return MANUAL_SORT;
  const startsDescending = field === "priority" || field === "updatedAt";
  return { field, direction: startsDescending ? "desc" : "asc" };
}
