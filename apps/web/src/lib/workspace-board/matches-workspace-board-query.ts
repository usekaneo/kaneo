import type { WorkspaceBoardQuery } from "@/fetchers/task/get-workspace-board";
import { workspaceDueTime } from "./workspace-due-time";
import { assigneeFilterValues } from "@/lib/task-filters/assignee-filter-values";
import type Task from "@/types/task";

type QueryTask = Pick<
  Task,
  "projectId" | "status" | "priority" | "dueDate" | "dueDateTimeZone"
> & {
  userId?: string | null;
  assignees?: Task["assignees"];
};

function listed(filter: string | undefined, value: string | null | undefined) {
  return !filter || (value != null && filter.split(",").includes(value));
}

/**
 * Whether a task passes the filters the server applied to a workspace board.
 * Returns `undefined` when the client cannot tell: label filters match on
 * label groups only the server resolves.
 */
export function matchesWorkspaceBoardQuery(
  task: QueryTask,
  query: WorkspaceBoardQuery,
): boolean | undefined {
  if (
    !listed(query.projectIds, task.projectId) ||
    !listed(query.status, task.status) ||
    !listed(query.priority, task.priority) ||
    !assigneeFilterValues(task).some((value) =>
      listed(query.assigneeIds, value),
    )
  ) {
    return false;
  }
  if (query.dueAfter || query.dueBefore) {
    const due = workspaceDueTime(task, query.dueDateFilterTimeZone);
    if (due === null) return false;
    if (
      (query.dueAfter && due < new Date(query.dueAfter).getTime()) ||
      (query.dueBefore && due > new Date(query.dueBefore).getTime())
    ) {
      return false;
    }
  }
  return query.labelIds ? undefined : true;
}
