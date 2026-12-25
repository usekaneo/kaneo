import type { QueryClient } from "@tanstack/react-query";
import { invalidateMyWork } from "@/lib/invalidate-my-work";
import { invalidateProjectFieldValues } from "@/lib/invalidate-project-field-values";
import { removeWorkspaceBoardTask } from "@/lib/workspace-board/sync-workspace-board-task";
import type { ProjectWithTasks } from "@/types/project";
import type { DeletedTask } from "./bulk-delete-error";
import { removeTaskFromProject } from "./remove-task-from-project";
import { removeTasksFromRelations } from "./remove-task-from-relations";

export function reconcileDeletedTasks(
  client: QueryClient,
  deleted: DeletedTask[],
) {
  if (!deleted.length) return;
  const taskIds = new Set(deleted.map((task) => task.id));
  client.removeQueries({
    predicate: ({ queryKey }) =>
      queryKey.length === 2 &&
      (queryKey[0] === "task" || queryKey[0] === "custom-field-values") &&
      typeof queryKey[1] === "string" &&
      taskIds.has(queryKey[1]),
  });
  for (const projectId of new Set(deleted.map((task) => task.projectId))) {
    const queryKey = ["tasks", projectId];
    client.setQueryData<ProjectWithTasks>(queryKey, (board) =>
      board ? removeTaskFromProject(board, taskIds) : undefined,
    );
    invalidateProjectFieldValues(client, projectId);
    void client.invalidateQueries({ queryKey });
  }
  for (const taskId of taskIds) removeWorkspaceBoardTask(client, taskId);
  removeTasksFromRelations(client, taskIds);
  invalidateMyWork(client);
  void client.invalidateQueries({ queryKey: ["projects"] });
}
