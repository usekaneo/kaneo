import type { ReactNode } from "react";
import { Link2 } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ExternalLinksAccordion } from "@/components/external-links/external-links-accordion";
import { PluginTaskPanels } from "@/components/plugins/plugin-task-panels";
import { Button } from "@/components/ui/button";
import useDeleteTaskRelation from "@/hooks/mutations/task-relation/use-delete-task-relation";
import useExternalLinks from "@/hooks/queries/external-link/use-external-links";
import useGetTask from "@/hooks/queries/task/use-get-task";
import useGetTaskRelations from "@/hooks/queries/task-relation/use-get-task-relations";
import { useWorkspacePermission } from "@/hooks/use-workspace-permission";
import { cn } from "@/lib/cn";
import { toast } from "@/lib/toast";
import type { ExternalLink } from "@/types/external-link";
import { TaskActivity } from "./task-activity";
import TaskDescription from "./task-description";
import { TaskParentLink } from "./task-parent-link";
import { SubtaskLinkPicker } from "./subtask-link-picker";
import TaskRelations from "./task-relations";
import TaskSubtasks from "./task-subtasks";
import TaskTitle from "./task-title";
import { TaskTimeTracking } from "./task-time-tracking";

type TaskDetailsContentProps = {
  taskId: string | undefined;
  projectId: string;
  workspaceId: string;
  className?: string;
  variant?: "sheet" | "page";
  properties?: ReactNode;
};

export default function TaskDetailsContent({
  taskId,
  projectId,
  workspaceId,
  className,
  variant = "sheet",
  properties,
}: TaskDetailsContentProps) {
  const { t } = useTranslation();
  const [isLinkingParent, setIsLinkingParent] = useState(false);
  const { data: task } = useGetTask(taskId ?? "");
  const { data: externalLinks = [], isLoading: isLoadingExternalLinks } =
    useExternalLinks(taskId ?? "");
  const { data: relations = [] } = useGetTaskRelations(taskId ?? "");
  const { canUpdateTasks } = useWorkspacePermission();
  const { mutateAsync: deleteRelation, isPending: unlinkPending } =
    useDeleteTaskRelation(taskId ?? "");

  const parentRelations = relations.filter(
    (rel) => rel.relationType === "subtask" && rel.targetTaskId === taskId,
  );

  if (!taskId) return null;

  return (
    <div className={cn("flex flex-col", className)}>
      <div className="flex flex-col gap-2.5 pb-4">
        {parentRelations.map(
          (relation) =>
            relation.sourceTask && (
              <TaskParentLink
                key={relation.id}
                parent={relation.sourceTask}
                projectId={projectId}
                workspaceId={workspaceId}
                canEdit={canUpdateTasks()}
                unlinkPending={unlinkPending}
                onUnlink={async () => {
                  try {
                    await deleteRelation(relation.id);
                  } catch (error) {
                    toast.error(
                      error instanceof Error
                        ? error.message
                        : t("tasks:subtasks.unlinkError"),
                    );
                  }
                }}
              />
            ),
        )}
        {canUpdateTasks() && (
          <Button
            variant="ghost"
            size="xs"
            className="w-fit text-muted-foreground"
            data-task-action="setParent"
            onClick={() => setIsLinkingParent(true)}
          >
            <Link2 />
            {t("tasks:subtasks.chooseParent")}
          </Button>
        )}
        {isLinkingParent && (
          <SubtaskLinkPicker
            taskId={taskId}
            workspaceId={workspaceId}
            direction="parent"
            onClose={() => setIsLinkingParent(false)}
          />
        )}
        <TaskTitle taskId={taskId} size={variant === "page" ? "lg" : "md"} />
      </div>

      {properties}

      <TaskDescription taskId={taskId} />

      <div className="mt-6 flex flex-col gap-6">
        {task && (
          <TaskSubtasks
            taskId={taskId}
            projectId={projectId}
            workspaceId={workspaceId}
            parentStatus={task.status}
            parentTaskTitle={task.title}
          />
        )}
        <TaskRelations
          taskId={taskId}
          projectId={projectId}
          workspaceId={workspaceId}
        />
        <TaskTimeTracking key={taskId} taskId={taskId} />
        <ExternalLinksAccordion
          taskId={taskId}
          externalLinks={externalLinks as ExternalLink[]}
          isLoading={isLoadingExternalLinks}
        />
        <PluginTaskPanels
          taskId={taskId}
          projectId={projectId}
          workspaceId={workspaceId}
          taskWorkspaceId={task?.workspaceId}
        />
      </div>

      <TaskActivity
        taskId={taskId}
        projectId={projectId}
        workspaceId={workspaceId}
        className="mt-8 border-border border-t pt-6"
      />
    </div>
  );
}
