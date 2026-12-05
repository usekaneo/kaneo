import {
  closestCorners,
  DndContext,
  type DragEndEvent,
  type DragOverEvent,
  DragOverlay,
  type DragStartEvent,
  MouseSensor,
  TouchSensor,
  type UniqueIdentifier,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { snapCenterToCursor } from "@dnd-kit/modifiers";
import { Archive, Clock, Flag } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useReducedMotion } from "motion/react";
import { useTranslation } from "react-i18next";
import { priorityColorsTaskCard } from "@/constants/priority-colors";
import { useReorderTasks } from "@/hooks/mutations/task/use-reorder-tasks";
import { useBoardMoveQueue } from "@/components/kanban-board/use-board-move-queue";
import { markBoardCacheChanged } from "@/lib/board-cache-version";
import { toast } from "@/lib/toast";
import { useTaskViewShortcuts } from "@/components/project/task-view-keys/use-task-view-shortcuts";
import { useCollapsedSections } from "@/hooks/use-collapsed-sections";
import { cn } from "@/lib/cn";
import useBacklogBulkSelectionStore from "@/store/backlog-bulk-selection";
import { useIsFetching, useQueryClient } from "@tanstack/react-query";
import type { ProjectWithTasks } from "@/types/project";
import BacklogBulkToolbar from "../bulk-selection/backlog-bulk-toolbar";
import CreateTaskModal from "../shared/modals/create-task-modal";
import BacklogSection from "./backlog-section";
import { moveBacklogTask } from "./move-backlog-task";

type BacklogListViewProps = {
  project?: ProjectWithTasks;
  disableDragDrop?: boolean;
};

function BacklogListView({
  project,
  disableDragDrop = false,
}: BacklogListViewProps) {
  const { t } = useTranslation();
  const reduceMotion = useReducedMotion();
  const { mutate: reorder, isPending: isReordering } = useReorderTasks();
  const queryClient = useQueryClient();
  const setAvailableTasks = useBacklogBulkSelectionStore(
    (state) => state.setAvailableTasks,
  );
  const clearFocus = useBacklogBulkSelectionStore((state) => state.clearFocus);
  const [activeId, setActiveId] = useState<UniqueIdentifier | null>(null);
  const [overColumnId, setOverColumnId] = useState<string | null>(null);
  const { isExpanded, toggleSection, toggleAllSections } = useCollapsedSections(
    project?.id,
    "backlog",
  );
  const [isTaskModalOpen, setIsTaskModalOpen] = useState(false);
  const [activeColumn, setActiveColumn] = useState<string | null>(null);

  useEffect(() => {
    if (project) {
      const visibleTaskIds: string[] = [];
      if (isExpanded("planned")) {
        visibleTaskIds.push(
          ...(project.plannedTasks || []).map((task) => task.id),
        );
      }
      if (isExpanded("archived")) {
        visibleTaskIds.push(
          ...(project.archivedTasks || []).map((task) => task.id),
        );
      }
      setAvailableTasks(visibleTaskIds);
    }
  }, [project, isExpanded, setAvailableTasks]);

  useEffect(() => {
    clearFocus();
  }, [clearFocus]);

  const sensors = useSensors(
    useSensor(MouseSensor, {
      activationConstraint: { distance: disableDragDrop ? 999999 : 8 },
    }),
    useSensor(TouchSensor, {
      activationConstraint: {
        delay: disableDragDrop ? 999999 : 200,
        tolerance: 8,
      },
    }),
  );

  const handleDragStart = (event: DragStartEvent) => {
    setActiveId(event.active.id);
  };

  const handleDragOver = (event: DragOverEvent) => {
    const { over } = event;
    if (!over || !activeId) {
      setOverColumnId(null);
      return;
    }

    if (over.id === "planned" || over.id === "archived") {
      setOverColumnId(over.id.toString());
      return;
    }

    const taskId = over.id.toString();
    const plannedTasks = project?.plannedTasks || [];
    const archivedTasks = project?.archivedTasks || [];

    if (plannedTasks.some((task) => task.id === taskId)) {
      setOverColumnId("planned");
    } else if (archivedTasks.some((task) => task.id === taskId)) {
      setOverColumnId("archived");
    } else {
      setOverColumnId(null);
    }
  };

  const projectId = project?.id ?? "";
  const isFetching =
    useIsFetching({ queryKey: ["tasks", projectId], exact: true }) > 0;
  const { queueMove } = useBoardMoveQueue({
    projectId,
    waiting: isReordering || isFetching,
    disabled: disableDragDrop,
    onMove: ({ activeId, overId }, onSettled) => {
      const key = ["tasks", projectId];
      const current = queryClient.getQueryData<ProjectWithTasks>(key);
      const moved = current && moveBacklogTask(current, activeId, overId);
      if (!current || !moved) {
        onSettled();
        return;
      }

      for (const task of moved.tasks)
        markBoardCacheChanged(queryClient, projectId, task.id);
      queryClient.setQueryData(key, moved.project);
      reorder(
        {
          projectId,
          tasks: moved.tasks,
          expectedTasks: moved.expectedTasks,
          previousBoard: current,
        },
        { onSettled: (_result, error) => onSettled(Boolean(error)) },
      );
    },
    onCancel: () => toast.error(t("tasks:board.reorderFailed")),
  });

  const moveTask = (activeId: string, overId: string) =>
    queueMove({ activeId, overId });

  const resetDrag = () => {
    setActiveId(null);
    setOverColumnId(null);
  };

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    resetDrag();
    if (over) moveTask(active.id.toString(), over.id.toString());
  };

  useTaskViewShortcuts({
    layout: "list",
    selection: useBacklogBulkSelectionStore,
    getGroups: () => [
      {
        id: "planned",
        taskIds: (project?.plannedTasks ?? []).map((task) => task.id),
        collapsed: !isExpanded("planned"),
      },
      {
        id: "archived",
        taskIds: (project?.archivedTasks ?? []).map((task) => task.id),
        collapsed: !isExpanded("archived"),
      },
    ],
    project,
    enabled: activeId === null,
    canMove: !disableDragDrop,
    onMove: moveTask,
    onToggleGroup: toggleSection,
    onToggleAllGroups: () => toggleAllSections(["planned", "archived"]),
  });

  const openPlannedTaskModal = useCallback(() => {
    setIsTaskModalOpen(true);
    setActiveColumn("planned");
  }, []);

  if (!project) {
    return null;
  }

  const plannedTasks = project.plannedTasks || [];
  const archivedTasks = project.archivedTasks || [];

  const activeTask =
    project.plannedTasks.find((task) => task.id === activeId) ||
    project.archivedTasks.find((task) => task.id === activeId);

  return (
    <DndContext
      sensors={sensors}
      accessibility={{
        screenReaderInstructions: {
          draggable: t("tasks:board.keyboardInstructions"),
        },
      }}
      collisionDetection={closestCorners}
      onDragStart={handleDragStart}
      onDragOver={handleDragOver}
      onDragEnd={handleDragEnd}
      onDragCancel={resetDrag}
      modifiers={[snapCenterToCursor]}
    >
      <div className="w-full h-full overflow-auto bg-muted/20">
        <div className="divide-y divide-border/50">
          <BacklogSection
            sectionId="planned"
            title={t("tasks:backlog.sections.planned")}
            icon={Clock}
            tasks={plannedTasks}
            isExpanded={isExpanded("planned")}
            showDropIndicator={activeId !== null && overColumnId === "planned"}
            onToggle={toggleSection}
            onAddTask={openPlannedTaskModal}
          />

          <BacklogSection
            sectionId="archived"
            title={t("tasks:backlog.sections.archived")}
            icon={Archive}
            tasks={archivedTasks}
            isExpanded={isExpanded("archived")}
            showDropIndicator={activeId !== null && overColumnId === "archived"}
            onToggle={toggleSection}
          />
        </div>
      </div>

      <DragOverlay dropAnimation={reduceMotion ? null : undefined}>
        {activeTask && (
          <div className="bg-card border border-border rounded-lg shadow-lg p-2 max-w-[200px] cursor-grabbing">
            <div className="flex items-center gap-2">
              <div className="flex-shrink-0">
                <Flag
                  className={cn(
                    "w-3 h-3",
                    priorityColorsTaskCard[
                      activeTask.priority as keyof typeof priorityColorsTaskCard
                    ],
                  )}
                />
              </div>

              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] font-mono text-muted-foreground">
                    {project?.slug}-{activeTask.number}
                  </span>
                  <span className="text-xs text-foreground truncate">
                    {activeTask.title}
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}
      </DragOverlay>

      <CreateTaskModal
        open={isTaskModalOpen}
        projectId={project?.id}
        onClose={() => setIsTaskModalOpen(false)}
        status={activeColumn ?? "planned"}
      />

      <BacklogBulkToolbar />
    </DndContext>
  );
}

export default BacklogListView;
