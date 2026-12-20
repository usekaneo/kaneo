import type { ProjectWithTasks } from "@/types/project";
import type Task from "@/types/task";

/** Preserve board-only metadata while applying a bounded task refresh. */
export function patchBoardTask(
  board: ProjectWithTasks,
  taskId: string,
  update?: Partial<Task>,
) {
  let patch = update;
  if (patch && "description" in patch) {
    const deferred =
      new TextEncoder().encode(patch.description ?? "").byteLength > 64 * 1024;
    patch = {
      ...patch,
      description: deferred ? null : patch.description,
      descriptionDeferred: patch.descriptionDeferred ?? deferred,
    };
  }
  const isTask = (task: Task) => task.id === taskId;
  const sourceIndex = board.columns.findIndex((column) =>
    column.tasks.some(isTask),
  );
  const existing =
    board.columns[sourceIndex]?.tasks.find(isTask) ??
    board.plannedTasks.find(isTask) ??
    board.archivedTasks.find(isTask);
  const belongs = patch && patch.projectId === board.id;
  const task =
    belongs && patch
      ? ({
          ...existing,
          ...patch,
          assigneeId:
            "userId" in patch
              ? (patch.userId ?? null)
              : (existing?.assigneeId ?? null),
        } as Task)
      : undefined;
  const columns = board.columns.map((column) => ({
    ...column,
    tasks: column.tasks.filter((task) => task.id !== taskId),
  }));
  const plannedTasks = board.plannedTasks.filter((task) => task.id !== taskId);
  const archivedTasks = board.archivedTasks.filter(
    (task) => task.id !== taskId,
  );
  if (task) {
    let target: Task[];
    if (task.status === "planned" || task.status === "archived") {
      target = task.status === "planned" ? plannedTasks : archivedTasks;
      task.columnId = null;
    } else if (
      patch?.columnId === undefined &&
      sourceIndex !== -1 &&
      columns[sourceIndex].slug === task.status
    ) {
      // Partial edits have no column ID. The cached bucket is already exact.
      target = columns[sourceIndex].tasks;
    } else {
      const matches = columns.filter(
        (column) =>
          column.slug === task.status &&
          (patch?.columnId == null || column.columnId === patch.columnId),
      );
      if (matches.length !== 1) return null;
      target = matches[0].tasks;
      if (patch?.columnId === undefined) task.columnId = matches[0].columnId;
    }
    target.push(task);
    target.sort((left, right) => (left.position ?? 0) - (right.position ?? 0));
  }
  return { ...board, columns, plannedTasks, archivedTasks };
}
