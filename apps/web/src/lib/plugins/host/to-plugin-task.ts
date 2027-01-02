import type { PluginTask } from "@kaneo/plugin-sdk/web";
import { getTaskAssignees } from "@/lib/task-assignees";
import type { TaskAssignee } from "@/types/task";
import { selectedDueDay, selectedStartDay } from "@/lib/display-due-date";

type DateValue = string | Date | null | undefined;

type TaskSource = {
  id: string;
  projectId: string;
  number: number | null;
  title: string;
  description: string | null;
  status: string;
  priority: string | null;
  userId: string | null;
  assigneeName: string | null;
  assignees?: TaskAssignee[];
  startDate: DateValue;
  dueDate: DateValue;
  dueDateTimeZone?: string | null;
};

type BoardSource = {
  columns: Array<{ tasks: TaskSource[] }>;
  plannedTasks?: TaskSource[];
};

export function toIsoDate(value: DateValue): string | null {
  if (value === null || value === undefined || value === "") return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export function toPluginTask(task: TaskSource): PluginTask {
  const dueDate = toIsoDate(task.dueDate);
  const startDate = toIsoDate(task.startDate);
  const dueDay = selectedDueDay({
    dueDate: typeof task.dueDate === "string" ? task.dueDate : dueDate,
    dueDateTimeZone: task.dueDateTimeZone,
  });
  const startDay = selectedStartDay({
    startDate: typeof task.startDate === "string" ? task.startDate : startDate,
    dueDate,
    dueDateTimeZone: task.dueDateTimeZone,
  });
  return {
    id: task.id,
    projectId: task.projectId,
    number: task.number ?? null,
    title: task.title,
    description: task.description ?? null,
    status: task.status,
    priority: task.priority ?? null,
    assignees: getTaskAssignees(task).map(({ id, name }) => ({ id, name })),
    startDate,
    dueDate,
    ...(startDay && { startDay }),
    ...(dueDay && { dueDay }),
    ...(dueDay &&
      task.dueDateTimeZone && { dueDateTimeZone: task.dueDateTimeZone }),
  };
}

export function flattenBoardTasks(board: BoardSource): PluginTask[] {
  const seen = new Set<string>();
  const tasks: PluginTask[] = [];
  for (const task of [
    ...board.columns.flatMap((column) => column.tasks),
    ...(board.plannedTasks ?? []),
  ]) {
    if (seen.has(task.id)) continue;
    seen.add(task.id);
    tasks.push(toPluginTask(task));
  }
  return tasks;
}
