import { motion, useReducedMotion } from "motion/react";
import { Unlink } from "lucide-react";
import { useTranslation } from "react-i18next";
import TaskCardContextMenuContent from "@/components/kanban-board/task-card-context-menu/task-card-context-menu-content";
import { Button } from "@/components/ui/button";
import { ContextMenu, ContextMenuTrigger } from "@/components/ui/context-menu";
import useGetProject from "@/hooks/queries/project/use-get-project";
import { cn } from "@/lib/cn";
import { getColumnIcon } from "@/lib/column";
import { EASE_OUT } from "@/lib/motion";
import type Task from "@/types/task";
import { ReferenceAssigneeButton } from "./sections/reference-assignee-button";
import { ReferenceStatusButton } from "./sections/reference-status-button";
import { TaskReferenceRow } from "./sections/task-reference-row";

type SubtaskRowProps = {
  task: Task;
  tasks: Task[];
  projectId: string;
  parentProjectId: string;
  workspaceId: string;
  workspaceSlug?: string | null;
  isSelected: boolean;
  isFocused: boolean;
  isCompleted: boolean;
  canEdit: boolean;
  selectionRadius: string;
  assignee: {
    user?: { image?: string | null; name?: string | null } | null;
  } | null;
  onToggleComplete: () => void;
  onNavigate: () => void;
  onDeleteClick: () => void;
  onUnlink: () => void;
  unlinkPending: boolean;
};

export default function SubtaskRow({
  task,
  tasks,
  projectId,
  parentProjectId,
  workspaceId,
  workspaceSlug,
  isSelected,
  isFocused,
  isCompleted,
  canEdit,
  selectionRadius,
  assignee,
  onToggleComplete,
  onNavigate,
  onDeleteClick,
  onUnlink,
  unlinkPending,
}: SubtaskRowProps) {
  const reduceMotion = useReducedMotion();
  const { t } = useTranslation();
  const { data: project } = useGetProject({ id: projectId, workspaceId });
  const archived = task.status === "archived";
  const archivedIcon = isCompleted ? "CheckCircle2" : "Circle";

  return (
    <motion.div
      layout={!reduceMotion}
      initial={reduceMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
      animate={reduceMotion ? { opacity: 1 } : { opacity: 1, height: "auto" }}
      exit={reduceMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
      transition={{ duration: 0.2, ease: EASE_OUT }}
    >
      <ContextMenu>
        <ContextMenuTrigger asChild>
          <TaskReferenceRow
            className={cn(
              selectionRadius,
              isSelected && "bg-primary/10 hover:bg-primary/15",
              isFocused && !isSelected && "bg-accent",
            )}
            status={
              <ReferenceStatusButton
                aria-pressed={isCompleted}
                aria-label={t("tasks:subtasks.completeAria")}
                disabled={!canEdit || archived}
                onClick={onToggleComplete}
              >
                {getColumnIcon(
                  task.status,
                  isCompleted,
                  archived ? archivedIcon : undefined,
                )}
              </ReferenceStatusButton>
            }
            displayId={
              project?.slug && task.number != null
                ? `${project.slug}-${task.number}`
                : null
            }
            projectName={
              projectId === parentProjectId ? undefined : project?.name
            }
            title={task.title}
            done={isCompleted}
            onOpen={onNavigate}
            tag={
              archived ? (
                <span className="shrink-0 text-muted-foreground text-xs">
                  {t("tasks:status.archived")}
                </span>
              ) : undefined
            }
            assignee={
              <ReferenceAssigneeButton
                tasks={tasks}
                workspaceId={workspaceId}
                name={assignee?.user?.name ?? task.assigneeName}
                image={assignee?.user?.image}
              />
            }
            action={
              canEdit && (
                <Button
                  variant="ghost"
                  size="icon-xs"
                  data-subtask-unlink
                  title={t("tasks:subtasks.unlink")}
                  aria-label={t("tasks:subtasks.removeChild", {
                    title: task.title,
                  })}
                  disabled={unlinkPending}
                  onClick={onUnlink}
                >
                  <Unlink className="size-3" />
                </Button>
              )
            }
          />
        </ContextMenuTrigger>

        <TaskCardContextMenuContent
          task={task}
          taskCardContext={{
            projectId,
            worskpaceId: workspaceId,
            workspaceSlug,
          }}
          onDeleteClick={onDeleteClick}
        />
      </ContextMenu>
    </motion.div>
  );
}
