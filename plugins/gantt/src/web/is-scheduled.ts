import type { PluginTask } from "@kaneo/plugin-sdk/web";
import { parseTaskDate } from "./timeline.js";

export function isScheduled(task: PluginTask): boolean {
  return (
    parseTaskDate(task.startDay ?? task.startDate) !== null ||
    parseTaskDate(task.dueDay ?? task.dueDate) !== null
  );
}
