import type { ProjectWithTasks } from "@/types/project";
import type { BoardMove } from "./use-board-move-queue";
import { columnKey } from "./column-key";
import { findTaskColumn } from "./drag-preview/find-task-column";

export function captureBoardMove(
  project: ProjectWithTasks,
  move: BoardMove,
): BoardMove | null {
  const from = findTaskColumn(project, move.activeId);
  const to = findTaskColumn(project, move.overId);
  if (!from || !to) return null;
  return {
    ...move,
    expectedColumns: { source: columnKey(from), destination: columnKey(to) },
  };
}

export function canReplayMove(project: ProjectWithTasks, move: BoardMove) {
  const { activeId, overId, expectedGroupId, expectedColumns } = move;
  if (expectedColumns) {
    const current = captureBoardMove(project, move)?.expectedColumns;
    if (
      current?.source !== expectedColumns.source ||
      current.destination !== expectedColumns.destination
    )
      return false;
  }
  if (expectedGroupId === undefined) return true;
  const tasks =
    expectedGroupId === "planned"
      ? project.plannedTasks
      : expectedGroupId === "archived"
        ? project.archivedTasks
        : findTaskColumn(project, expectedGroupId)?.tasks;
  return Boolean(
    tasks?.some((task) => task.id === activeId) &&
    tasks.some((task) => task.id === overId),
  );
}
