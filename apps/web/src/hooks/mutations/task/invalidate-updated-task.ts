import type { TaskChanges } from "@kaneo/plugin-sdk/web";
import type { QueryClient } from "@tanstack/react-query";
import { invalidateMyWork } from "@/lib/invalidate-my-work";
import { invalidateTaskRelations } from "@/lib/invalidate-task-relations";

export function invalidateTaskActivity(
  queryClient: QueryClient,
  taskId: string,
) {
  void queryClient.invalidateQueries({ queryKey: ["task", taskId] });
  void queryClient.invalidateQueries({ queryKey: ["notifications"] });
  void queryClient.invalidateQueries({ queryKey: ["projects"] });
  void queryClient.invalidateQueries({ queryKey: ["activities", taskId] });
}

export function invalidateUpdatedTask(
  queryClient: QueryClient,
  taskId: string,
  changes?: TaskChanges,
) {
  invalidateMyWork(queryClient);
  invalidateTaskActivity(queryClient, taskId);

  // Linked tasks embed these four fields. Date and description patches leave them unchanged.
  if (
    !changes ||
    changes.title !== undefined ||
    changes.priority !== undefined ||
    changes.status !== undefined ||
    changes.assigneeIds !== undefined
  ) {
    void invalidateTaskRelations(queryClient, taskId);
  }
}
