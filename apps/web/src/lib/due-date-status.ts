import { differenceInCalendarDays } from "date-fns";
import { parseTaskDate } from "./task-schedule";

export type DueDateStatus =
  | "overdue"
  | "due-soon"
  | "far-future"
  | "no-due-date";

type CompletionColumn = {
  id?: string;
  columnId?: string | null;
  slug: string;
  isFinal: boolean;
};

// The board and the columns endpoint use different names for the same ID.
// Match the assigned-tasks API for older records with no ID and duplicate slugs.
export function resolveTaskColumn<T extends CompletionColumn>(
  status: string,
  columns: T[],
  columnId?: string | null,
) {
  if (status === "planned" || status === "archived") return undefined;
  const assigned = columnId
    ? columns.find((column) => (column.columnId ?? column.id) === columnId)
    : undefined;
  return (
    assigned ??
    columns.find((column) => column.slug === status && column.isFinal) ??
    columns.find((column) => column.slug === status || column.id === status)
  );
}

// Columns are user-configurable, so completion comes from the column's isFinal
// flag. The slug check is the fallback for surfaces that render before columns
// load, or that never have them.
export function isTaskCompleted(
  status: string,
  columns?: CompletionColumn[],
  columnId?: string | null,
): boolean {
  if (status === "archived") return true;
  if (columns?.length) {
    return resolveTaskColumn(status, columns, columnId)?.isFinal ?? false;
  }
  return status === "done";
}

export function getDueDateStatus(
  dueDate: string | null,
  isCompleted = false,
  today = Date.now(),
): DueDateStatus {
  const due = parseTaskDate(dueDate);
  if (!due) return "no-due-date";
  // A finished task cannot be late, so it keeps the neutral badge.
  if (isCompleted) return "far-future";

  const diffInDays = differenceInCalendarDays(due, today);

  if (diffInDays < 0) return "overdue";
  if (diffInDays <= 3) return "due-soon";
  return "far-future";
}

export const dueDateStatusColors = {
  overdue: "bg-destructive/10 text-destructive-foreground",
  "due-soon": "bg-warning/10 text-warning-foreground",
  "far-future": "bg-muted/50 text-muted-foreground",
  "no-due-date": "bg-muted/50 text-muted-foreground",
} as const;

export const dueDateStatusIcons = {
  overdue: "calendar-x",
  "due-soon": "calendar-clock",
  "far-future": "calendar",
  "no-due-date": "calendar",
} as const;
