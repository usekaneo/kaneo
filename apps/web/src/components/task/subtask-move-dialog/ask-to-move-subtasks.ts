import {
  type MovableSubtask,
  previewSubtaskMoves,
} from "@/fetchers/task/preview-subtask-moves";
import { type SubtaskMoveRequest, useSubtaskMoveStore } from "./store";

/**
 * Ask whether subtasks should follow their parents to a new status. Returns
 * the subtasks to move, or none if there are none or the user leaves them.
 */
export async function askToMoveSubtasks(
  taskIds: string[],
  status: string,
): Promise<MovableSubtask[]> {
  const [parentId] = taskIds;
  if (parentId === undefined) return [];
  // The question is optional. Without an answer the tasks still move alone.
  const subtasks = await previewSubtaskMoves(taskIds, status).catch(() => []);
  if (subtasks.length === 0) return [];
  return new Promise((resolve) => {
    const request: SubtaskMoveRequest = {
      parentId,
      subtasks,
      status,
      answer: (moveSubtasks) => {
        useSubtaskMoveStore.setState(({ requests }) => ({
          requests: requests.filter((other) => other !== request),
        }));
        resolve(moveSubtasks ? subtasks : []);
      },
    };
    useSubtaskMoveStore.setState(({ requests }) => ({
      requests: [...requests, request],
    }));
  });
}
