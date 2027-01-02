import { client } from "@kaneo/libs";
import { MAX_REORDER_TASKS } from "@/lib/task-reorder-limits";
import { HttpError } from "@/lib/http-error";

export type TaskReorder = {
  projectId: string;
  expectedTasks?: { id: string; position: number | null; status: string }[];
  tasks: { id: string; position: number; status?: string }[];
  moveSubtasks?: boolean;
};
export default async function reorderTasks(json: TaskReorder) {
  const rows = json.expectedTasks;
  // A single write can depend on more than 10,000 rows. Keep the write and
  // its precondition in one request, including on self-hosted HTTP instances.
  const request =
    rows && rows.length > MAX_REORDER_TASKS
      ? {
          ...json,
          expectedTasks: (
            await import("./compact-reorder-snapshot")
          ).compactReorderSnapshot(rows),
        }
      : json;
  const response = await client.task.reorder.$post({ json: request });
  if (!response.ok) throw await HttpError.fromResponse(response);
  return response.json();
}
