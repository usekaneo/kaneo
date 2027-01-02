import type Task from "@/types/task";
import { displayDueDate, selectedStartDay } from "./display-due-date";
import { parseTaskDate } from "./task-schedule";

export type SortField =
  | "position"
  | "createdAt"
  | "updatedAt"
  | "priority"
  | "startDate"
  | "dueDate"
  | "title"
  | "number";

export type SortDirection = "asc" | "desc";

export type SortConfig = {
  field: SortField;
  direction: SortDirection;
};

const priorityOrder: Record<string, number> = {
  urgent: 4,
  high: 3,
  medium: 2,
  low: 1,
};

export function getPriorityValue(priority: string | null): number {
  if (!priority) return 0;
  return priorityOrder[priority] ?? 0;
}

/** Tasks without the date stay last in both directions. */
function sortByDate(
  tasks: Task[],
  direction: SortDirection,
  dateOf: (task: Task) => string | null | undefined,
) {
  const times = new Map(
    tasks.map((task) => [task, parseTaskDate(dateOf(task))?.getTime()]),
  );
  return [...tasks].sort((a, b) => {
    const left = times.get(a);
    const right = times.get(b);
    if (left === undefined || right === undefined) {
      return Number(left === undefined) - Number(right === undefined);
    }
    return direction === "asc" ? left - right : right - left;
  });
}

export function sortTasks(tasks: Task[], config: SortConfig): Task[] {
  if (config.field === "position") {
    return tasks;
  }
  if (config.field === "startDate") {
    return sortByDate(
      tasks,
      config.direction,
      (task) => selectedStartDay(task) ?? task.startDate,
    );
  }
  if (config.field === "updatedAt") {
    return sortByDate(tasks, config.direction, (task) => task.updatedAt);
  }

  const dueTimes =
    config.field === "dueDate"
      ? new Map(
          tasks.map((task) => [
            task,
            parseTaskDate(displayDueDate(task))?.getTime(),
          ]),
        )
      : undefined;
  const sorted = [...tasks].sort((a, b) => {
    let comparison = 0;

    switch (config.field) {
      case "priority": {
        comparison =
          getPriorityValue(a.priority) - getPriorityValue(b.priority);
        break;
      }
      case "dueDate": {
        const aDate = dueTimes?.get(a) ?? 0;
        const bDate = dueTimes?.get(b) ?? 0;
        if (!a.dueDate && !b.dueDate) comparison = 0;
        else if (!a.dueDate) comparison = 1;
        else if (!b.dueDate) comparison = -1;
        else comparison = aDate - bDate;
        break;
      }
      case "createdAt": {
        comparison =
          new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
        break;
      }
      case "title": {
        comparison = a.title.localeCompare(b.title);
        break;
      }
      case "number": {
        comparison = (a.number ?? 0) - (b.number ?? 0);
        break;
      }
    }

    return config.direction === "asc" ? comparison : -comparison;
  });

  return sorted;
}
