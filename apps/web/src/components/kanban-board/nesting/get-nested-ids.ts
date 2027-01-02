import type Task from "@/types/task";
import { nestColumnTasks } from "./nest-column-tasks";

/** The cards nested below a card, which a drag carries along. */
export function getNestedIds(tasks: readonly Task[], taskId: string) {
  const rows = nestColumnTasks(tasks);
  const start = rows.findIndex((row) => row.task.id === taskId);
  if (start < 0) return [];
  return rows
    .slice(start + 1, start + 1 + rows[start].nestedCount)
    .map((row) => row.task.id);
}
