import { useMutation, useQueryClient } from "@tanstack/react-query";
import deleteTask from "@/fetchers/task/delete-task";
import { reconcileDeletedTasks } from "./reconcile-deleted-tasks";

export function useDeleteTask() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: deleteTask,
    onSuccess: (deletedTask) =>
      reconcileDeletedTasks(queryClient, [deletedTask]),
  });
}
