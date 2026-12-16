import { Archive, Plus } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import CreateTaskModal from "@/components/shared/modals/create-task-modal";
import { useWorkspacePermission } from "@/hooks/use-workspace-permission";
import { getColumnIcon } from "@/lib/column";
import type { ProjectWithTasks } from "@/types/project";
import { ArchiveTasksModal } from "../../shared/modals/archive-tasks-modal";
import { useArchiveTasks } from "../../shared/modals/use-archive-tasks";

type ColumnHeaderProps = {
  projectId: string;
  workspaceId: string;
  archiveTasks: ProjectWithTasks["columns"][number]["tasks"];
  column: ProjectWithTasks["columns"][number];
  disableCollectionActions?: boolean;
  disableTaskCreation?: boolean;
};

export function ColumnHeader({
  projectId,
  workspaceId,
  column,
  archiveTasks,
  disableCollectionActions = false,
  disableTaskCreation = false,
}: ColumnHeaderProps) {
  const { t } = useTranslation();
  const { canUpdateTasks, canCreateTasks } = useWorkspacePermission();
  const canTask = canUpdateTasks();
  const canCreate = canCreateTasks();

  const { openArchive, archiveModal } = useArchiveTasks(
    { id: projectId, workspaceId },
    [{ ...column, tasks: archiveTasks }],
    disableCollectionActions || !canTask,
  );
  const [isTaskModalOpen, setIsTaskModalOpen] = useState(false);

  return (
    <div className="flex h-8 items-center justify-between gap-2">
      <div className="flex min-w-0 items-center gap-2">
        <span className="text-chip-icon">
          {getColumnIcon(column.id, column.isFinal, column.icon)}
        </span>
        <span className="truncate font-medium text-[13px] text-board-title leading-5">
          {column.name}
        </span>
        <span className="text-board-id text-xs tabular-nums">
          {column.tasks.length}
        </span>
      </div>

      <div className="flex items-center">
        {canTask && column.isFinal && column.tasks.length > 0 && (
          <button
            type="button"
            disabled={disableCollectionActions}
            onClick={() => openArchive(column)}
            className="flex size-6 cursor-pointer items-center justify-center rounded-md text-chip-icon transition-colors hover:bg-chip-hover hover:text-board-title"
            title={t("tasks:listView.archiveAllTooltip")}
            aria-label={t("tasks:listView.archiveAllTooltip")}
          >
            <Archive className="size-3.5" />
          </button>
        )}
        {canCreate && !disableTaskCreation && (
          <button
            type="button"
            onClick={() => setIsTaskModalOpen(true)}
            className="flex size-6 cursor-pointer items-center justify-center rounded-md text-chip-icon transition-colors hover:bg-chip-hover hover:text-board-title"
            title={t("tasks:kanban.addTask")}
          >
            <Plus className="size-3.5" />
          </button>
        )}
      </div>

      <CreateTaskModal
        open={isTaskModalOpen}
        onClose={() => setIsTaskModalOpen(false)}
        projectId={projectId}
        status={column.id}
      />

      <ArchiveTasksModal {...archiveModal} />
    </div>
  );
}
