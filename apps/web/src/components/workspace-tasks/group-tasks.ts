import type { ProjectWithTasks } from "@/types/project";
import type Task from "@/types/task";

type BoardColumn = ProjectWithTasks["columns"][number];

export type GroupBy = "person" | "project";

export type TaskGroup = {
  /** A user id or project id; null holds unassigned tasks. */
  key: string | null;
  name: string | null;
  image: string | null;
  total: number;
  statuses: Array<{ column: BoardColumn; tasks: Task[] }>;
};

/**
 * Regroup a status board by assignee or project. Statuses keep the board's
 * column order and tasks keep their order within a column. Groups sort by
 * name, with the viewer first and unassigned tasks last.
 */
export function groupTasks(
  columns: BoardColumn[],
  groupBy: GroupBy,
  options: {
    currentUserId?: string;
    projectNames?: Map<string, string>;
  } = {},
): TaskGroup[] {
  const groups = new Map<string | null, TaskGroup>();

  for (const column of columns) {
    for (const task of column.tasks) {
      const byPerson = groupBy === "person";
      const key = byPerson ? task.userId || null : task.projectId;
      let group = groups.get(key);
      if (!group) {
        group = {
          key,
          name: byPerson
            ? task.assigneeName
            : (options.projectNames?.get(task.projectId) ?? null),
          image: byPerson ? (task.assigneeImage ?? null) : null,
          total: 0,
          statuses: [],
        };
        groups.set(key, group);
      }
      let status = group.statuses.at(-1);
      if (status?.column !== column) {
        status = { column, tasks: [] };
        group.statuses.push(status);
      }
      status.tasks.push(task);
      group.total += 1;
    }
  }

  const rank = (group: TaskGroup) => {
    if (group.key === null) return 2;
    return group.key === options.currentUserId ? 0 : 1;
  };

  return [...groups.values()].sort(
    (left, right) =>
      rank(left) - rank(right) ||
      (left.name ?? "").localeCompare(right.name ?? ""),
  );
}
