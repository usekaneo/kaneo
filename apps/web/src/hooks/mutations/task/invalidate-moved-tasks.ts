import type { QueryClient } from "@tanstack/react-query";
import { invalidateMyWork } from "@/lib/invalidate-my-work";
import { invalidateProjectFieldValues } from "@/lib/invalidate-project-field-values";
import { invalidateTaskRelations } from "@/lib/invalidate-task-relations";
import { WORKSPACE_BOARD_KEY } from "@/lib/workspace-board/update-active-workspace-boards";

export function invalidateMovedTasks(
  queryClient: QueryClient,
  taskIds: ReadonlySet<string>,
  projectIds: ReadonlySet<string>,
) {
  invalidateMyWork(queryClient);
  for (const projectId of projectIds) {
    invalidateProjectFieldValues(queryClient, projectId);
    queryClient.invalidateQueries({ queryKey: ["tasks", projectId] });
    // The list view reads relations per project, and moving a task changes
    // which edges are internal to each side. The websocket broadcast skips
    // the window that started the move, so this is the only path that
    // refreshes it for whoever performed it.
    queryClient.invalidateQueries({
      queryKey: ["task-relations", "project", projectId],
    });
  }
  for (const taskId of taskIds) {
    for (const key of [
      "custom-field-values",
      "external-links",
      "task",
      "activities",
    ])
      void queryClient.invalidateQueries({ queryKey: [key, taskId] });
  }
  void invalidateTaskRelations(queryClient, taskIds);
  // The tasks change project identity; the merged board reloads instead.
  queryClient.invalidateQueries({ queryKey: WORKSPACE_BOARD_KEY });
  queryClient.invalidateQueries({ queryKey: ["projects"] });
  queryClient.invalidateQueries({ queryKey: ["notifications"] });
}
