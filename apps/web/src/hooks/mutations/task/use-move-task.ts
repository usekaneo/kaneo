import { useMutation, useQueryClient } from "@tanstack/react-query";
import { FolderInputIcon } from "lucide-react";
import { useTranslation } from "react-i18next";
import moveTask from "@/fetchers/task/move-task";
import { toast } from "@/lib/toast";
import { invalidateMovedTasks } from "./invalidate-moved-tasks";

export function useMoveTask() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: moveTask,
    onSuccess: (result, variables) => {
      invalidateMovedTasks(
        queryClient,
        new Set([variables.taskId]),
        new Set([result.sourceProjectId, result.destinationProjectId]),
      );
      toast.success(t("tasks:move.success"), { icon: FolderInputIcon });
    },
    onError: (error) => {
      toast.error(
        error instanceof Error ? error.message : t("tasks:move.error"),
      );
    },
  });
}
