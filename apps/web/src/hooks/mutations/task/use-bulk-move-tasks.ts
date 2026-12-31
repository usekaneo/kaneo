import { useMutation, useQueryClient } from "@tanstack/react-query";
import moveTask from "@/fetchers/task/move-task";
import { isUnauthorizedError } from "@/lib/http-error";
import { invalidateMovedTasks } from "./invalidate-moved-tasks";

type BulkMove = {
  tasks: { taskId: string; destinationStatus?: string }[];
  destinationProjectId: string;
};

export function useBulkMoveTasks() {
  const queryClient = useQueryClient();

  return useMutation({
    // Moves must fail offline instead of running later against a changed board.
    networkMode: "always",
    mutationFn: async ({ tasks, destinationProjectId }: BulkMove) => {
      const moved = new Set<string>();
      const projectIds = new Set([destinationProjectId]);
      // One at a time: each move takes the next task number and position, so
      // the tasks keep their order in the destination project.
      for (const task of tasks) {
        const result = await moveTask({ ...task, destinationProjectId }).catch(
          (error) => {
            // Every later move would fail too, and the mutation cache redirects to sign-in.
            if (isUnauthorizedError(error)) throw error;
            return null;
          },
        );
        if (!result) continue;
        moved.add(task.taskId);
        projectIds.add(result.sourceProjectId);
      }
      return { moved, projectIds };
    },
    onSuccess: ({ moved, projectIds }) => {
      if (moved.size) invalidateMovedTasks(queryClient, moved, projectIds);
    },
  });
}
