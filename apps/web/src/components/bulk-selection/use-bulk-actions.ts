import {
  ArchiveIcon,
  CalendarDaysIcon,
  CircleDotIcon,
  SquareKanbanIcon,
  SquircleDashedIcon,
  TagIcon,
  Trash2Icon,
  UserRoundIcon,
} from "lucide-react";
import { createElement, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useBulkOperations } from "@/hooks/mutations/task/use-bulk-operations";
import useGetLabelsByWorkspace from "@/hooks/queries/label/use-get-labels-by-workspace";
import useActiveWorkspace from "@/hooks/queries/workspace/use-active-workspace";
import useGetProjectMembers from "@/hooks/queries/workspace-users/use-get-project-members";
import { useWorkspacePermission } from "@/hooks/use-workspace-permission";
import { PriorityGlyph } from "@/components/task-chips/priority-glyph";
import { type ToastIcon, toast } from "@/lib/toast";
import { useCachedProject } from "@/hooks/queries/task/use-cached-project";

export function useBulkActions(
  selectedTaskIds: Set<string>,
  removeFromSelection: (taskIds: readonly string[]) => void,
) {
  const { t } = useTranslation();
  const project = useCachedProject();
  const operations = useBulkOperations();
  const { data: workspace } = useActiveWorkspace();
  const { data: members = [] } = useGetProjectMembers({
    workspaceId: workspace?.id ?? "",
    projectId: project?.id ?? "",
  });
  const { data: workspaceLabels = [] } = useGetLabelsByWorkspace(
    workspace?.id ?? "",
  );
  const { canUpdateTasks, canDeleteTasks, canAssignTasks, canUpdateLabels } =
    useWorkspacePermission();
  const [deleteTaskIds, setDeleteTaskIds] = useState<string[] | null>(null);
  const [lastDeleteCount, setLastDeleteCount] = useState(0);

  const labels = useMemo(() => {
    const byName = new Map<string, (typeof workspaceLabels)[number]>();
    for (const label of workspaceLabels) {
      const existing = byName.get(label.name);
      if (!existing || (label.taskId === null && existing.taskId !== null)) {
        byName.set(label.name, label);
      }
    }
    return Array.from(byName.values());
  }, [workspaceLabels]);

  const count = selectedTaskIds.size;

  const run = async (
    action: (taskIds: string[]) => Promise<unknown>,
    success: string,
    icon: ToastIcon,
    error: string,
  ) => {
    try {
      const taskIds = Array.from(selectedTaskIds);
      await action(taskIds);
      toast.success(success, { icon });
      removeFromSelection(taskIds);
    } catch (_error) {
      toast.error(error);
    }
  };

  return {
    count,
    columns: project?.columns ?? [],
    members,
    labels,
    permissions: {
      edit: canUpdateTasks(),
      delete: canDeleteTasks(),
      assign: canAssignTasks(),
      labels: canUpdateLabels(),
    },
    changeStatus: (status: string) =>
      run(
        (taskIds) => operations.bulkChangeStatus({ taskIds, status }),
        t("tasks:bulk.updateSuccess", { count }),
        CircleDotIcon,
        t("tasks:bulk.updateError"),
      ),
    setPriority: (priority: string) =>
      run(
        (taskIds) => operations.bulkPriority({ taskIds, priority }),
        t("tasks:bulk.updateSuccess", { count }),
        ({ className }) =>
          createElement(PriorityGlyph, { priority, className }),
        t("tasks:bulk.updatePriorityError"),
      ),
    assign: (userId: string) =>
      run(
        (taskIds) => operations.bulkAssign({ taskIds, userId }),
        t("tasks:bulk.assignSuccess", { count }),
        UserRoundIcon,
        t("tasks:bulk.assignError"),
      ),
    addLabel: (labelId: string) =>
      run(
        (taskIds) => operations.bulkAddLabel({ taskIds, labelId }),
        t("tasks:bulk.addLabelSuccess", { count }),
        TagIcon,
        t("tasks:bulk.addLabelError"),
      ),
    setDueDate: (date: Date | undefined) =>
      run(
        (taskIds) =>
          operations.bulkDueDate({
            taskIds,
            dueDate: date?.toISOString() ?? null,
          }),
        t("tasks:bulk.updateSuccess", { count }),
        CalendarDaysIcon,
        t("tasks:bulk.updateDueDateError"),
      ),
    moveToBacklog: () =>
      run(
        operations.bulkMoveToBacklog,
        t("tasks:bulk.moveToBacklogSuccess", { count }),
        SquircleDashedIcon,
        t("tasks:bulk.moveToBacklogError"),
      ),
    moveToBoard: (status: string) =>
      run(
        (taskIds) => operations.bulkMoveToBoard({ taskIds, status }),
        t("tasks:bulk.moveToBoardSuccess", { count }),
        SquareKanbanIcon,
        t("tasks:bulk.moveToBoardError"),
      ),
    archive: () =>
      run(
        operations.bulkArchive,
        t("tasks:bulk.archiveSuccess", { count }),
        ArchiveIcon,
        t("tasks:bulk.archiveError"),
      ),
    deleteConfirm: {
      open: deleteTaskIds !== null,
      count: deleteTaskIds?.length ?? lastDeleteCount,
      pending: operations.isDeleting,
      request: () => {
        if (deleteTaskIds || count === 0) return;
        const targets = Array.from(selectedTaskIds);
        setDeleteTaskIds(targets);
        setLastDeleteCount(targets.length);
      },
      onOpenChange: (open: boolean) => {
        if (!open) setDeleteTaskIds(null);
      },
      confirm: async () => {
        if (!deleteTaskIds) return;
        try {
          await operations.bulkDelete(deleteTaskIds);
          toast.success(
            t("tasks:bulk.deleteSuccess", { count: deleteTaskIds.length }),
            { icon: Trash2Icon },
          );
          setDeleteTaskIds(null);
          removeFromSelection(deleteTaskIds);
        } catch (_error) {
          toast.error(t("tasks:bulk.deleteError"));
        }
      },
    },
  };
}

export type BulkActions = ReturnType<typeof useBulkActions>;
