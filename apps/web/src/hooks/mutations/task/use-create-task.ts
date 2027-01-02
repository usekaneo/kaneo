import { useMutation, useQueryClient } from "@tanstack/react-query";
import { invalidateMyWork } from "@/lib/invalidate-my-work";
import { invalidateProjectFieldValues } from "@/lib/invalidate-project-field-values";
import createTask, {
  type CreateTaskRequest,
} from "@/fetchers/task/create-task";
import { trackFirstTask } from "@/lib/analytics/activation";
import { WORKSPACE_BOARD_KEY } from "@/lib/workspace-board/update-active-workspace-boards";

function useCreateTask() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      title,
      description,
      assigneeIds,
      projectId,
      status,
      startDate,
      dueDate,
      priority,
      customFields,
      draftAssetIds,
      recurrence,
      parentTaskId,
      creationId,
    }: CreateTaskRequest) =>
      createTask(
        title,
        description,
        projectId,
        assigneeIds,
        status,
        startDate ? new Date(startDate) : undefined,
        dueDate ? new Date(dueDate) : undefined,
        priority,
        customFields,
        draftAssetIds,
        recurrence,
        parentTaskId,
        creationId,
      ),
    onSuccess: (_data, variables) => {
      invalidateMyWork(queryClient);
      queryClient.invalidateQueries({ queryKey: WORKSPACE_BOARD_KEY });
      void queryClient.invalidateQueries({ queryKey: ["projects"] });
      trackFirstTask();
      void queryClient.invalidateQueries({
        queryKey: ["tasks", variables.projectId],
      });
      invalidateProjectFieldValues(queryClient, variables.projectId);
      if (variables.parentTaskId) {
        void queryClient.invalidateQueries({
          queryKey: ["task-relations", variables.parentTaskId],
          refetchType: "all",
        });
        void queryClient.invalidateQueries({
          queryKey: ["task-relations", "project", variables.projectId],
        });
      }
    },
  });
}

export default useCreateTask;
