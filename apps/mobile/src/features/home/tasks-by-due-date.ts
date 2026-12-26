import type { AssignedTask } from "@/lib/api/types";
import { displayDueDate } from "@/lib/display-due-date";
import { parseInstant } from "@/lib/format";

export function tasksByDueDate(tasks: AssignedTask[]) {
  return tasks
    .map((task) => ({
      task,
      time:
        parseInstant(displayDueDate(task))?.getTime() ??
        Number.MAX_SAFE_INTEGER,
    }))
    .sort((a, b) => a.time - b.time)
    .map(({ task }) => task);
}
