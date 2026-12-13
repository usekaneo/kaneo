import { useMutation, useQueryClient } from "@tanstack/react-query";
import bulkOperation from "@/fetchers/task/bulk-operation";
import { invalidateMyWork } from "@/lib/invalidate-my-work";
import { isPerTaskRelationQuery } from "@/lib/relation-query-keys";

// Each ID becomes a bound parameter in the server's status update.
const BATCH_SIZE = 1000;

type ArchiveTasks = {
  projectId: string;
  taskIds: string[];
};

export function useBulkArchiveTasks() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ taskIds }: ArchiveTasks) => {
      for (let start = 0; start < taskIds.length; start += BATCH_SIZE) {
        const batch = taskIds.slice(start, start + BATCH_SIZE);
        const result = await bulkOperation({
          taskIds: batch,
          operation: "updateStatus",
          value: "archived",
        });
        if (!result.success || result.updatedCount !== batch.length)
          throw new Error("Not all requested tasks were archived");
      }
    },
    // Earlier batches may have committed even if a later request failed.
    onSettled: (_result, _error, { projectId, taskIds }) => {
      const ids = new Set(taskIds);
      void queryClient.invalidateQueries({
        predicate: (query) => {
          const [name, id] = query.queryKey;
          return (
            isPerTaskRelationQuery(query) ||
            ((name === "task" || name === "activities") &&
              typeof id === "string" &&
              ids.has(id))
          );
        },
      });
      void queryClient.invalidateQueries({ queryKey: ["projects"] });
      void queryClient.invalidateQueries({ queryKey: ["notifications"] });
      invalidateMyWork(queryClient);
      return queryClient.invalidateQueries({ queryKey: ["tasks", projectId] });
    },
  });
}
