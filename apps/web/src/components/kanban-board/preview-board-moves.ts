import type { ProjectWithTasks } from "@/types/project";
import { canReplayMove } from "./can-replay-move";
import { moveBoardTask } from "./move-task";
import type { BoardMove } from "./use-board-move-queue";

export function previewBoardMoves(
  project: ProjectWithTasks,
  moves: BoardMove[],
  appendOnly: boolean,
) {
  return moves.reduce((board, move) => {
    if (!canReplayMove(board, move)) return board;
    return (
      moveBoardTask(
        board,
        move.activeId,
        move.overId,
        appendOnly,
        move.insertAfterTarget,
        false,
      )?.project ?? board
    );
  }, project);
}
