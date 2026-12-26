import type { Column, Task } from "@/lib/api/types";
import { displayDueDate } from "@/lib/display-due-date";
import { daysOverdue, today } from "@/lib/format";
import { STATUS_ARCHIVED, STATUS_PLANNED } from "@/lib/style";

export function taskStatus(
  task: Pick<Task, "status" | "columnId" | "dueDate" | "dueDateTimeZone">,
  columns: Column[],
) {
  // Match the assigned-tasks API for duplicate slugs and legacy tasks without an ID.
  const column =
    task.status === STATUS_PLANNED || task.status === STATUS_ARCHIVED
      ? undefined
      : (columns.find((col) => col.id === task.columnId) ??
        columns.find((col) => col.slug === task.status && col.isFinal) ??
        columns.find((col) => col.slug === task.status));
  // Task details can load even when the project columns request fails.
  const missingWorkflow =
    columns.length === 0 && task.status !== STATUS_PLANNED;
  const late =
    task.status === STATUS_ARCHIVED || column?.isFinal || missingWorkflow
      ? 0
      : daysOverdue(displayDueDate(task), today(task.dueDateTimeZone));
  return { column, late, overdue: late > 0 };
}
