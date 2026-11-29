import type { QueryClient } from "@tanstack/react-query";
import { invalidateMyWork } from "@/lib/invalidate-my-work";

export function invalidateBulkTaskStatus(
  queryClient: QueryClient,
  taskIds: string[],
) {
  for (const taskId of taskIds) {
    void queryClient.invalidateQueries({ queryKey: ["task", taskId] });
    void queryClient.invalidateQueries({
      queryKey: ["activities", taskId],
    });
  }
  void queryClient.invalidateQueries({ queryKey: ["tasks"] });
  void queryClient.invalidateQueries({ queryKey: ["projects"] });
  void queryClient.invalidateQueries({ queryKey: ["notifications"] });
  invalidateMyWork(queryClient);
}
