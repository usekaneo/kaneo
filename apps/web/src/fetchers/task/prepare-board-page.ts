import { isExternalLink } from "@/fetchers/external-link/is-external-link";
import { isLabel } from "@/fetchers/label/is-label";
import { requireRecordList } from "@/fetchers/require-record-list";
import type { ProjectWithTasks } from "@/types/project";
import type Task from "@/types/task";
import type { BoardPage } from "./board-page";

function prepareTasks(tasks: Task[], columnId?: string) {
  for (const task of requireRecordList(tasks)) {
    if (typeof task.title !== "string") throw new Error("Invalid task title");
    if (task.labels !== undefined) requireRecordList(task.labels, isLabel);
    if (task.externalLinks !== undefined)
      requireRecordList(task.externalLinks, isExternalLink);
    // Board responses carry the persistent ID once per private column.
    if (columnId) task.columnId = columnId;
  }
}

// Each page may be rendered before the next request has completed.
export function prepareBoardPage<T extends ProjectWithTasks>(
  page: BoardPage<T>,
  expectedPage: number,
) {
  const { data, pagination } = page;
  const related = pagination.relatedTotalPages ?? 1;
  if (
    pagination.page !== expectedPage ||
    !Number.isSafeInteger(pagination.totalPages) ||
    pagination.totalPages < 1 ||
    !Number.isSafeInteger(related) ||
    related < 1
  )
    throw new Error("Invalid board pagination");
  for (const column of requireRecordList(data.columns)) {
    if (typeof column.name !== "string" || typeof column.slug !== "string") {
      throw new Error("Invalid board column");
    }
    prepareTasks(column.tasks, column.columnId);
  }
  prepareTasks(data.archivedTasks);
  prepareTasks(data.plannedTasks);
  return page;
}
