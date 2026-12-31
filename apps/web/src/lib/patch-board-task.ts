import type { ProjectWithTasks } from "@/types/project";
import type Task from "@/types/task";
import { boundBoardDescription } from "./bound-board-description";

/** Preserve board-only metadata while applying a bounded task refresh. */
export function patchBoardTask(
  board: ProjectWithTasks,
  taskId: string,
  update?: Partial<Task>,
) {
  const patch = boundBoardDescription(update);
  const isTask = (task: Task) => task.id === taskId;
  const source = board.columns.find((column) => column.tasks.some(isTask));
  const existing =
    source?.tasks.find(isTask) ??
    board.plannedTasks.find(isTask) ??
    board.archivedTasks.find(isTask);
  if (!existing && (!patch?.id || patch.projectId !== board.id)) return board;
  const task =
    patch && patch.projectId === board.id
      ? ({
          ...existing,
          ...patch,
          assigneeId:
            "userId" in patch
              ? (patch.userId ?? null)
              : (existing?.assigneeId ?? null),
        } as Task)
      : undefined;

  let target:
    | ProjectWithTasks["columns"][number]
    | "planned"
    | "archived"
    | undefined;
  if (task) {
    if (task.status === "planned" || task.status === "archived") {
      target = task.status;
      task.columnId = null;
    } else if (
      patch?.columnId === undefined &&
      source &&
      (patch?.status === undefined || source.slug === task.status)
    ) {
      // A partial edit keeps its column, even when multiple columns share a slug.
      target = source;
    } else {
      const matches = board.columns.filter(
        (column) =>
          column.slug === task.status &&
          (patch?.columnId == null || column.columnId === patch.columnId),
      );
      if (matches.length !== 1) return null;
      target = matches[0];
      if (patch?.columnId === undefined) task.columnId = target.columnId;
    }
  }

  function updateList(tasks: Task[], destination: boolean) {
    const index = tasks.findIndex(isTask);
    if (index === -1 && !destination) return tasks;
    const next = tasks.filter((item) => item.id !== taskId);
    if (destination && task) {
      // A field edit must preserve the order of tasks with equal positions.
      if (index !== -1 && tasks[index].position === task.position) {
        next.splice(index, 0, task);
      } else {
        // Match the board query: position ASC NULLS LAST, then task ID.
        const position = task.position ?? Infinity;
        const before = next.findIndex(
          (other) =>
            (other.position ?? Infinity) > position ||
            (other.position === task.position && other.id > task.id),
        );
        next.splice(before === -1 ? next.length : before, 0, task);
      }
    }
    return next;
  }

  return {
    ...board,
    columns: board.columns.map((column) => {
      const tasks = updateList(column.tasks, column === target);
      return tasks === column.tasks ? column : { ...column, tasks };
    }),
    plannedTasks: updateList(board.plannedTasks, target === "planned"),
    archivedTasks: updateList(board.archivedTasks, target === "archived"),
  };
}
