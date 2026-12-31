import { addWeeks, isSameWeek } from "date-fns";
import type Task from "@/types/task";

export type BoardFilters = {
  status: string[] | null;
  priority: string[] | null;
  assignee: string[] | null;
  dueDate: string[] | null;
  labels: string[] | null;
};

export function filterTasks(tasks: Task[], filters: BoardFilters): Task[] {
  const { status, priority, assignee, dueDate, labels } = filters;
  const today = new Date();
  return tasks.filter((task) => {
    if (status?.length && !status.includes(task.status)) return false;
    if (priority?.length && !priority.includes(task.priority ?? ""))
      return false;
    if (assignee?.length && !assignee.includes(task.userId ?? "")) return false;
    if (
      labels?.length &&
      !task.labels.some((label) => labels.includes(label.id))
    )
      return false;

    if (!dueDate?.length) return true;
    if (!task.dueDate) return dueDate.includes("No due date");
    const date = new Date(task.dueDate);
    return (
      (dueDate.includes("Due this week") && isSameWeek(date, today)) ||
      (dueDate.includes("Due next week") &&
        isSameWeek(date, addWeeks(today, 1)))
    );
  });
}
