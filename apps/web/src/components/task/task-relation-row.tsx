import { useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { useGetColumns } from "@/hooks/queries/column/use-get-columns";
import useGetProject from "@/hooks/queries/project/use-get-project";
import type useGetTaskRelations from "@/hooks/queries/task-relation/use-get-task-relations";
import { getColumnIcon } from "@/lib/column";
import type Task from "@/types/task";
import { ReferenceAssigneeButton } from "./sections/reference-assignee-button";
import { ReferenceStatusButton } from "./sections/reference-status-button";
import { type RelationKind, RelationTag } from "./sections/relation-tag";
import { TaskReferenceRow } from "./sections/task-reference-row";
import SubtaskStatusPopover from "./subtask-status-popover";

type Relations = NonNullable<ReturnType<typeof useGetTaskRelations>["data"]>;

type TaskRelationRowProps = {
  linkedTask: NonNullable<Relations[number]["targetTask"]>;
  kind: RelationKind;
  projectId: string;
  workspaceId: string;
  assignee?: { name?: string | null; image?: string | null } | null;
  canEdit: boolean;
  onRemove: () => void;
};

export function TaskRelationRow({
  linkedTask,
  kind,
  projectId,
  workspaceId,
  assignee,
  canEdit,
  onRemove,
}: TaskRelationRowProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { data: project } = useGetProject({
    id: linkedTask.projectId,
    workspaceId,
  });
  const { data: columns = [] } = useGetColumns(linkedTask.projectId);

  const task: Task = {
    id: linkedTask.id,
    title: linkedTask.title,
    number: linkedTask.number,
    description: null,
    status: linkedTask.status,
    priority: linkedTask.priority,
    startDate: null,
    dueDate: null,
    position: null,
    createdAt: "",
    updatedAt: "",
    userId: linkedTask.userId,
    assigneeId: linkedTask.userId,
    assigneeName: linkedTask.assigneeName,
    assigneeImage: "",
    projectId: linkedTask.projectId,
  };

  const openTask = () =>
    navigate({
      to: "/dashboard/workspace/$workspaceId/project/$projectId/task/$taskId",
      params: {
        workspaceId,
        projectId: linkedTask.projectId,
        taskId: linkedTask.id,
      },
    });

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <TaskReferenceRow
          status={
            <SubtaskStatusPopover
              tasks={[task]}
              projectId={linkedTask.projectId}
            >
              <ReferenceStatusButton aria-label={t("tasks:status.label")}>
                {getColumnIcon(
                  linkedTask.status,
                  linkedTask.isCompleted,
                  columns.find((column) => column.slug === linkedTask.status)
                    ?.icon,
                )}
              </ReferenceStatusButton>
            </SubtaskStatusPopover>
          }
          displayId={
            project?.slug && linkedTask.number != null
              ? `${project.slug}-${linkedTask.number}`
              : null
          }
          projectName={
            linkedTask.projectId === projectId ? undefined : project?.name
          }
          title={linkedTask.title}
          done={linkedTask.isCompleted}
          onOpen={openTask}
          tag={<RelationTag kind={kind} />}
          assignee={
            <ReferenceAssigneeButton
              tasks={[task]}
              workspaceId={workspaceId}
              name={assignee?.name ?? linkedTask.assigneeName}
              image={assignee?.image}
            />
          }
        />
      </ContextMenuTrigger>

      <ContextMenuContent className="w-40">
        <ContextMenuItem onClick={openTask}>
          <span>{t("tasks:relations.openTask")}</span>
        </ContextMenuItem>
        {canEdit && (
          <>
            <ContextMenuSeparator />
            <ContextMenuItem className="text-destructive" onClick={onRemove}>
              <span>{t("tasks:relations.removeRelation")}</span>
            </ContextMenuItem>
          </>
        )}
      </ContextMenuContent>
    </ContextMenu>
  );
}
