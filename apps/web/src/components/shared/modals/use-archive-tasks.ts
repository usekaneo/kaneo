import { ArchiveIcon } from "lucide-react";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import type { ExpectedColumn } from "@/fetchers/task/bulk-operation";
import { useBulkArchiveTasks } from "@/hooks/mutations/task/use-bulk-archive-tasks";
import { toast } from "@/lib/toast";
import type { ProjectWithTasks } from "@/types/project";

type Project = Pick<ProjectWithTasks, "id" | "workspaceId">;
type Column = Pick<
  ProjectWithTasks["columns"][number],
  "name" | "slug" | "columnId" | "isFinal"
> & {
  tasks: readonly { id: string }[];
};
type Selection = {
  expectedColumn: NonNullable<ExpectedColumn>;
  taskIds: string[];
};

function matchesSelection(
  { expectedColumn, taskIds }: Selection,
  project: Project | null | undefined,
  columns: readonly Column[],
) {
  const column = columns.find((c) => c.columnId === expectedColumn.columnId);
  if (
    !column?.isFinal ||
    project?.id !== expectedColumn.projectId ||
    project.workspaceId !== expectedColumn.workspaceId ||
    column.name !== expectedColumn.name ||
    column.slug !== expectedColumn.slug ||
    column.tasks.length !== taskIds.length
  )
    return false;

  // A reorder is harmless. A replacement with the same count needs confirmation.
  const current = new Set(column.tasks.map((task) => task.id));
  return (
    current.size === taskIds.length && taskIds.every((id) => current.has(id))
  );
}

export function useArchiveTasks(
  project: Project | null | undefined,
  columns: readonly Column[],
  disabled = false,
) {
  const { t } = useTranslation();
  const { mutateAsync: archive, isPending } = useBulkArchiveTasks();
  const [selection, setSelection] = useState<Selection | null>(null);
  const openArchive = useCallback(
    (visible: Column) => {
      if (
        disabled ||
        selection ||
        isPending ||
        !visible.isFinal ||
        !visible.tasks.length
      )
        return;
      const column = columns.find((c) => c.columnId === visible.columnId);
      if (
        !project ||
        !column?.columnId ||
        !column.isFinal ||
        column.name !== visible.name ||
        column.slug !== visible.slug ||
        !column.tasks.length
      ) {
        toast.error(t("tasks:bulk.archiveError"));
        return;
      }
      setSelection({
        taskIds: column.tasks.map((task) => task.id),
        expectedColumn: {
          projectId: project.id,
          workspaceId: project.workspaceId,
          columnId: column.columnId,
          name: column.name,
          slug: column.slug,
        },
      });
    },
    [disabled, selection, isPending, columns, project, t],
  );

  const canArchive =
    !disabled &&
    !isPending &&
    selection &&
    matchesSelection(selection, project, columns);
  const onConfirm = async () => {
    if (!canArchive || !selection) return;
    try {
      await archive(selection);
    } catch {
      toast.error(t("tasks:bulk.archiveError"));
      return;
    }
    toast.success(
      t("tasks:archive.success", { count: selection.taskIds.length }),
      {
        icon: ArchiveIcon,
      },
    );
    setSelection(null);
  };

  return {
    openArchive,
    archiveModal: {
      open: selection !== null,
      onClose: () => setSelection(null),
      disabled: !canArchive,
      onConfirm,
      taskCount: selection?.taskIds.length ?? 0,
    },
  };
}
