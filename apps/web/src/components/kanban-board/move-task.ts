import { produce } from "immer";
import { columnKey } from "./column-key";
import { findTaskColumn } from "./drag-preview/find-task-column";
import type { ProjectWithTasks } from "@/types/project";
import { placeMovedTask } from "./place-moved-task";

export function moveBoardTask(
  project: ProjectWithTasks,
  activeId: string,
  overId: string,
  appendOnly = false,
  insertAfterTarget?: boolean,
  withPositions = true,
) {
  const source = findTaskColumn(project, activeId);
  const destination = findTaskColumn(project, overId);
  if (
    !source?.tasks.some((task) => task.id === activeId) ||
    !destination ||
    activeId === overId ||
    (appendOnly && source === destination)
  )
    return null;
  const next = produce(project, (draft) => {
    const from = draft.columns[project.columns.indexOf(source)];
    const to = draft.columns[project.columns.indexOf(destination)];
    const sourceIndex = from.tasks.findIndex((task) => task.id === activeId);
    const [task] = from.tasks.splice(sourceIndex, 1);
    task.status = to.slug;
    if (from !== to && (to.columnId || task.columnId))
      task.columnId = to.columnId ?? null;
    let index = to.tasks.length;
    if (!appendOnly && overId !== columnKey(destination)) {
      index = to.tasks.findIndex((task) => task.id === overId);
      if (insertAfterTarget !== undefined) {
        index += insertAfterTarget ? 1 : 0;
      } else if (from !== to || sourceIndex <= index) {
        index += 1;
      }
    }
    to.tasks.splice(index, 0, task);
    if (withPositions) placeMovedTask(to.tasks, index, appendOnly);
  });
  const previous = new Map(
    project.columns
      .flatMap((column) => column.tasks)
      .map((task) => [task.id, task]),
  );
  const tasks = next.columns
    .flatMap((column) => column.tasks)
    .filter((task) => {
      const old = previous.get(task.id);
      return old?.position !== task.position || old.status !== task.status;
    })
    .map((task) => ({
      id: task.id,
      position: task.position ?? 0,
      ...(previous.get(task.id)?.status !== task.status
        ? { status: task.status }
        : {}),
    }));
  const expectedTasks = project.columns
    .filter((column) => column === source || column === destination)
    .flatMap((column) =>
      column.tasks.map((task) => ({
        id: task.id,
        position: task.position ?? null,
        status: task.status,
      })),
    );
  return { project: next, tasks, expectedTasks };
}
