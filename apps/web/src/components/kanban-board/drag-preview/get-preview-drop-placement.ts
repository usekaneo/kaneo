import type { ProjectWithTasks } from "@/types/project";
import { findTaskColumn } from "./find-task-column";
import { moveBoardTask } from "../move-task";
import { getVisualTaskPlacement } from "./get-visual-task-placement";
import { moveIntoHoveredColumn } from "./move-into-hovered-column";

export function getPreviewDropPlacement(
  board: ProjectWithTasks,
  activeId: string,
  overId: string,
) {
  if (!findTaskColumn(board, overId)) return null;
  const settled =
    moveIntoHoveredColumn(board, activeId, overId) ??
    (overId === activeId
      ? board
      : (moveBoardTask(board, activeId, overId, false, undefined, false)
          ?.project ?? board));
  return getVisualTaskPlacement(settled, activeId);
}
