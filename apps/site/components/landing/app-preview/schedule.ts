import { differenceInCalendarDays, parseISO } from "date-fns";
import type { ProjectWithTasks } from "@/types/project";
import type Task from "@/types/task";

export type ScheduledTask = Task & {
  scheduleStart: Date;
  scheduleEnd: Date;
  statusName: string;
};

export function parseTaskDate(value: string | null) {
  if (!value) return null;
  const parsed = parseISO(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function scheduledTasks(
  columns: ProjectWithTasks["columns"],
): ScheduledTask[] {
  return columns.flatMap((column) =>
    column.tasks.flatMap((task) => {
      const start = parseTaskDate(task.startDate);
      const due = parseTaskDate(task.dueDate);
      const first = start ?? due;
      const last = due ?? start;
      if (!first || !last) return [];
      return [
        {
          ...task,
          statusName: column.name,
          scheduleStart: first <= last ? first : last,
          scheduleEnd: first <= last ? last : first,
        },
      ];
    }),
  );
}

// A task covers both endpoint dates. CSS grid lines start at one and exclude the end line.
export function scheduleColumns(
  task: Pick<ScheduledTask, "scheduleStart" | "scheduleEnd">,
  rangeStart: Date,
  days: number,
) {
  const start = differenceInCalendarDays(task.scheduleStart, rangeStart);
  const end = differenceInCalendarDays(task.scheduleEnd, rangeStart);
  if (end < 0 || start >= days || days < 1) return null;
  return {
    columnStart: Math.max(0, start) + 1,
    columnEnd: Math.min(days, end + 1) + 1,
    continuesBefore: start < 0,
    continuesAfter: end >= days,
  };
}
