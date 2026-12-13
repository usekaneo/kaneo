import type { ProjectWithTasks } from "@/types/project";
import { columnKey } from "../column-key";

export function findTaskColumn(board: ProjectWithTasks, id: string) {
  const match = board.columns.find(
    (column) =>
      columnKey(column) === id || column.tasks.some((task) => task.id === id),
  );
  // Reorder writes can only address a status. Refuse ambiguous sources and
  // destinations, including a card used as a drop target.
  if (
    !match ||
    board.columns.some(
      (column) => column !== match && column.slug === match.slug,
    )
  )
    return;
  return match;
}
