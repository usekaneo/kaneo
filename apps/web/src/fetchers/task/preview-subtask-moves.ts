import { client } from "@kaneo/libs";
import { HttpError } from "@/lib/http-error";

export async function previewSubtaskMoves(taskIds: string[], status: string) {
  const response = await client.task["subtask-moves"].$post({
    json: { taskIds, status },
  });
  if (!response.ok) throw await HttpError.fromResponse(response);
  const { subtasks } = await response.json();
  return subtasks;
}

export type MovableSubtask = Awaited<
  ReturnType<typeof previewSubtaskMoves>
>[number];
