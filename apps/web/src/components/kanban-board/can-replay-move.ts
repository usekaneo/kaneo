import type { ProjectWithTasks } from "@/types/project";
import type { BoardMove } from "./use-board-move-queue";

export function canReplayMove(
  project: ProjectWithTasks,
  { activeId, overId, expectedGroupId }: BoardMove,
) {
  if (expectedGroupId === undefined) return true;
  const tasks =
    expectedGroupId === "planned"
      ? project.plannedTasks
      : expectedGroupId === "archived"
        ? project.archivedTasks
        : project.columns.find((column) => column.id === expectedGroupId)
            ?.tasks;
  return Boolean(
    tasks?.some((task) => task.id === activeId) &&
    tasks.some((task) => task.id === overId),
  );
}
