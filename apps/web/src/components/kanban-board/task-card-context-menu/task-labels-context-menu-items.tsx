import { useTranslation } from "react-i18next";
import {
  ContextMenuCheckboxItem,
  ContextMenuItem,
} from "@/components/ui/context-menu";
import useAttachLabelToTask from "@/hooks/mutations/label/use-attach-label-to-task";
import useDetachLabelFromTask from "@/hooks/mutations/label/use-detach-label-from-task";
import useGetLabelsByTask from "@/hooks/queries/label/use-get-labels-by-task";
import useGetLabelsByWorkspace from "@/hooks/queries/label/use-get-labels-by-workspace";
import { getTaskLabelOptions } from "@/lib/get-task-label-options";
import { resolveLabelColor } from "@/lib/label-color";
import { toast } from "@/lib/toast";

export function TaskLabelsContextMenuItems({
  taskId,
  workspaceId,
}: {
  taskId: string;
  workspaceId: string;
}) {
  const { t } = useTranslation();
  const taskLabels = useGetLabelsByTask(taskId);
  const workspaceLabels = useGetLabelsByWorkspace(workspaceId);
  const attach = useAttachLabelToTask();
  const detach = useDetachLabelFromTask();
  const isPending = attach.isPending || detach.isPending;

  if (taskLabels.isError || workspaceLabels.isError) {
    return (
      <ContextMenuItem
        closeOnClick={false}
        onClick={() => {
          void taskLabels.refetch();
          void workspaceLabels.refetch();
        }}
      >
        {t("settings:workspaceLabels.loadError")}
      </ContextMenuItem>
    );
  }

  if (taskLabels.isLoading || workspaceLabels.isLoading) {
    return (
      <ContextMenuItem disabled>{t("common:empty.loading")}</ContextMenuItem>
    );
  }

  const assignedLabels = taskLabels.data ?? [];
  const labels = getTaskLabelOptions(workspaceLabels.data ?? [], taskId);
  if (labels.length === 0) {
    return (
      <ContextMenuItem disabled>
        {t("tasks:popover.labels.empty")}
      </ContextMenuItem>
    );
  }

  return labels.map((label) => {
    const assigned = assignedLabels.find((item) => item.name === label.name);
    return (
      <ContextMenuCheckboxItem
        key={label.id}
        checked={Boolean(assigned)}
        disabled={isPending || (!assigned && label.taskId !== null)}
        closeOnClick={false}
        onCheckedChange={() => {
          void (async () => {
            try {
              if (assigned) {
                await detach.mutateAsync({ labelId: assigned.id });
              } else {
                await attach.mutateAsync({ labelId: label.id, taskId });
              }
            } catch (error) {
              toast.error(
                error instanceof Error
                  ? error.message
                  : t("tasks:popover.labels.updateError"),
              );
            }
          })();
        }}
      >
        <span
          aria-hidden="true"
          className="size-2 shrink-0 rounded-full"
          style={{ backgroundColor: resolveLabelColor(label.color) }}
        />
        <span className="truncate">{label.name}</span>
      </ContextMenuCheckboxItem>
    );
  });
}
