import { useMutation, useQueryClient } from "@tanstack/react-query";
import bulkOperation, {
  type ExpectedColumn,
} from "@/fetchers/task/bulk-operation";
import { invalidateMyWork } from "@/lib/invalidate-my-work";
import { isPerTaskRelationQuery } from "@/lib/relation-query-keys";

type ArchiveTasks = {
  expectedColumn: NonNullable<ExpectedColumn>;
  taskIds: string[];
};

export function useBulkArchiveTasks() {
  const queryClient = useQueryClient();
  return useMutation({
    networkMode: "always",
    mutationFn: async ({ taskIds, expectedColumn }: ArchiveTasks) => {
      // The server checks every selected row and the original column in one transaction.
      const result = await bulkOperation({
        taskIds,
        operation: "updateStatus",
        value: "archived",
        expectedColumn,
      });
      if (!result.success || result.updatedCount !== taskIds.length)
        throw new Error("Not all requested tasks were archived");
    },
    onSettled: (
      _result,
      _error,
      { expectedColumn: { projectId }, taskIds },
    ) => {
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
