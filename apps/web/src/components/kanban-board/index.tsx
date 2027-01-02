import { markBoardCacheChanged } from "@/lib/board-cache-version";
import {
  DndContext,
  type DragEndEvent,
  DragOverlay,
  type DragOverEvent,
  type DragStartEvent,
  type DropAnimation,
  defaultDropAnimationSideEffects,
  MouseSensor,
  TouchSensor,
  type UniqueIdentifier,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { useIsFetching, useQueryClient } from "@tanstack/react-query";
import { MAX_REORDER_TASKS } from "@/lib/task-reorder-limits";
import type { SortField } from "@/lib/sort-tasks";
import { toast } from "@/lib/toast";
import {
  type BoardColumn,
  type BoardTask,
  boardTaskProject,
  findBoardTask,
} from "@/lib/board-task";
import { useBulkSelectionEnabled } from "@/hooks/use-bulk-selection-enabled";
import { useSortFieldLabels } from "@/components/project/display/use-sort-field-labels";
import { useTranslation } from "react-i18next";
import { canReplayMove, captureBoardMove } from "./can-replay-move";
import { columnKey, duplicateStatuses } from "./column-key";
import { BlockedTasksContext } from "./blocked-tasks-context";
import { boardCollisionDetection } from "./board-collision-detection";
import { findTaskColumn } from "./drag-preview/find-task-column";
import { getBlockedTaskIds } from "./get-blocked-task-ids";
import { moveBoardTask } from "./move-task";
import { BoardNestingContext } from "./nesting/board-nesting-context";
import { useBoardNesting } from "./nesting/use-board-nesting";
import { useDragPreview } from "./drag-preview/use-drag-preview";
import { useReducedMotion } from "motion/react";
import { useEffect, useMemo, useState } from "react";
import { useReorderTasks } from "@/hooks/mutations/task/use-reorder-tasks";
import useGetProjectTaskRelations from "@/hooks/queries/task-relation/use-get-project-task-relations";
import { useTaskViewShortcuts } from "@/components/project/task-view-keys/use-task-view-shortcuts";
import { useProjectBackground } from "@/hooks/use-project-background";
import { cn } from "@/lib/cn";
import { EASE_OUT_CSS } from "@/lib/motion";
import { useBackgroundStore } from "@/store/background";
import useBulkSelectionStore from "@/store/bulk-selection";
import type { ProjectWithTasks } from "@/types/project";
import type Task from "@/types/task";
import BulkToolbar from "../bulk-selection/bulk-toolbar";
import Column from "./column";
import TaskCardContent from "./task-card/task-card-content";
import { type BoardMove, useBoardMoveQueue } from "./use-board-move-queue";
import { previewBoardMoves } from "./preview-board-moves";

type KanbanBoardProps = {
  project: ProjectWithTasks;
  completeProject?: ProjectWithTasks;
  projectTasks?: (tasks: Task[]) => Task[];
  disableDragDrop?: boolean;
  disableCollectionActions?: boolean;
  disableTaskCreation?: boolean;
  disableBulkActions?: boolean;
  /** Columns keep the server order; a drop only changes the column. */
  automaticSort?: SortField;
  /**
   * Cross-project boards cannot reorder, so a drop or keyboard move only
   * changes the task's status. When set, moves never reach the reorder request.
   */
  onTaskStatusChange?: (task: BoardTask, column: BoardColumn) => void;
};

function KanbanBoard({
  project,
  completeProject = project,
  projectTasks,
  disableDragDrop = false,
  disableCollectionActions = false,
  disableTaskCreation = false,
  disableBulkActions = false,
  automaticSort,
  onTaskStatusChange,
}: KanbanBoardProps) {
  const isAutomaticallySorted = automaticSort !== undefined;
  const queryClient = useQueryClient();
  const isFetching =
    useIsFetching({ queryKey: ["tasks", project.id], exact: true }) > 0;
  const isLoadingPages =
    isFetching && queryClient.getQueryData(["tasks", project.id]) === undefined;
  const setAvailableTasks = useBulkSelectionStore(
    (state) => state.setAvailableTasks,
  );
  const nesting = useBoardNesting(project.id);
  const { shownTaskIds } = nesting;
  const clearFocus = useBulkSelectionStore((state) => state.clearFocus);
  const [activeIsFinal, setActiveIsFinal] = useState<boolean | undefined>();
  const [activeId, setActiveId] = useState<UniqueIdentifier | null>(null);
  const [sortHintColumnId, setSortHintColumnId] = useState<string | null>(null);
  const [disableDropAnimation, setDisableDropAnimation] = useState(false);
  const [optimisticMove, setOptimisticMove] = useState<{
    base: ProjectWithTasks;
    move: BoardMove;
  } | null>(null);
  const { t } = useTranslation();
  const sortFieldLabels = useSortFieldLabels();
  const { mutate: reorder, isPending: isReordering } = useReorderTasks();
  const background = useProjectBackground({
    backgroundVersion: project.backgroundVersion,
    projectId: project.id,
    viewMode: "board",
  });
  const { setBackground } = useBackgroundStore();

  useEffect(() => {
    setBackground(background);
  }, [background, setBackground]);

  useEffect(() => {
    return () => setBackground(null);
  }, [setBackground]);

  useEffect(() => {
    if (project?.columns) {
      setAvailableTasks(project.columns.flatMap(shownTaskIds));
    }
  }, [project, setAvailableTasks, shownTaskIds]);

  useEffect(() => {
    clearFocus();
  }, [clearFocus]);

  useBulkSelectionEnabled(!disableBulkActions);

  const sensors = useSensors(
    useSensor(MouseSensor, {
      activationConstraint: { distance: disableDragDrop ? 999999 : 8 },
    }),
    useSensor(TouchSensor, {
      activationConstraint: {
        delay: disableDragDrop ? 999999 : 250,
        tolerance: 10,
      },
    }),
  );

  const reduceMotion = useReducedMotion();
  const dropAnimation: DropAnimation = {
    sideEffects: defaultDropAnimationSideEffects({
      styles: {
        active: {
          opacity: "0.8",
        },
      },
    }),
    duration: 250,
    easing: EASE_OUT_CSS,
  };

  const handleDragStart = (event: DragStartEvent) => {
    setActiveId(event.active.id);
    setDisableDropAnimation(false);
    nesting.startDrag(queuedProject, event.active.id.toString());
    const isFinal = event.active.data?.current?.isFinalColumn;
    setActiveIsFinal(typeof isFinal === "boolean" ? isFinal : undefined);
  };

  const resetDrag = () => {
    setActiveId(null);
    setSortHintColumnId(null);
    dragPreview.clear();
    nesting.endDrag();
  };

  const handleDragOver = ({ active, over }: DragOverEvent) => {
    const destination =
      over && findTaskColumn(queuedProject, over.id.toString());
    if (!over || !destination || disableDragDrop) {
      setSortHintColumnId(null);
      dragPreview.clear();
      return;
    }
    if (!isAutomaticallySorted) {
      dragPreview.hover(active, over);
      return;
    }
    setSortHintColumnId(columnKey(destination));
  };

  const onCancel = () => toast.error(t("tasks:board.reorderFailed"));
  const commitMove = (
    queued: BoardMove,
    onSettled: (failed?: boolean) => void,
  ) => {
    const { activeId, overId, insertAfterTarget } = queued;
    if (!project?.columns || disableDragDrop) {
      onSettled();
      return;
    }
    if (onTaskStatusChange) {
      const task = findBoardTask(project, String(activeId));
      const target = findTaskColumn(project, overId);
      if (task && target && target.slug !== task.status)
        onTaskStatusChange(task, target);
      // The status change keeps its own optimistic state and rollback, so the
      // queue does not need to hold the move until the server answers.
      onSettled();
      return;
    }
    const canonical = queryClient.getQueryData<ProjectWithTasks>([
      "tasks",
      project.id,
    ]);
    if (canonical?.id !== project.id || !canReplayMove(canonical, queued)) {
      onSettled(true);
      onCancel();
      return;
    }

    const moved =
      insertAfterTarget === undefined
        ? moveBoardTask(canonical, activeId, overId, isAutomaticallySorted)
        : moveBoardTask(canonical, activeId, overId, false, insertAfterTarget);
    if (!moved || !moved.tasks.length) {
      onSettled();
      return;
    }
    if (moved.tasks.length > MAX_REORDER_TASKS) {
      onSettled(true);
      onCancel();
      return;
    }
    setOptimisticMove({ base: completeProject, move: queued });
    for (const task of moved.tasks)
      markBoardCacheChanged(queryClient, project.id, task.id);
    queryClient.setQueryData(["tasks", project.id], moved.project);
    reorder(
      {
        projectId: project.id,
        tasks: moved.tasks,
        expectedTasks: moved.expectedTasks,
        previousBoard: canonical,
      },
      {
        onSettled: (_result, error) => {
          if (error) setOptimisticMove(null);
          onSettled(Boolean(error));
        },
      },
    );
  };

  const { queueMove, pendingMoves } = useBoardMoveQueue({
    projectId: project.id,
    waiting: isReordering || isFetching,
    disabled: disableDragDrop,
    onMove: commitMove,
    onCancel,
  });
  const queuedProject = useMemo(() => {
    const moves =
      optimisticMove?.base === completeProject
        ? [optimisticMove.move, ...pendingMoves]
        : pendingMoves;
    const preview = previewBoardMoves(project, moves, isAutomaticallySorted);
    if (!moves.length || !projectTasks) return preview;
    return {
      ...preview,
      columns: preview.columns.map((column) => ({
        ...column,
        tasks: projectTasks(column.tasks),
      })),
    };
  }, [
    project,
    completeProject,
    optimisticMove,
    pendingMoves,
    isAutomaticallySorted,
    projectTasks,
  ]);
  const dragPreview = useDragPreview(queuedProject);
  const ambiguous = useMemo(
    () => duplicateStatuses(completeProject.columns),
    [completeProject.columns],
  );
  const queueBoardMove = (move: BoardMove) => {
    const captured = captureBoardMove(queuedProject, move);
    if (!captured) return onCancel();
    queueMove(captured);
  };

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    const activeId = active.id.toString();
    const overId = over?.id.toString();
    const nested =
      overId && !isAutomaticallySorted
        ? nesting.resolveDrop(
            queuedProject,
            dragPreview.getShownBoard(),
            activeId,
            overId,
          )
        : undefined;
    const placement =
      nested ??
      (overId ? dragPreview.getDropPlacement(activeId, overId) : null);
    setDisableDropAnimation(Boolean(overId));
    resetDrag();
    if (!overId) return;
    queueBoardMove({
      activeId,
      overId: placement?.overId ?? overId,
      insertAfterTarget: placement?.insertAfterTarget,
    });
  };

  useTaskViewShortcuts({
    layout: "board",
    selection: useBulkSelectionStore,
    getGroups: () =>
      queuedProject.columns.map((column) => ({
        id: columnKey(column),
        taskIds: shownTaskIds(column),
      })),
    // Moving up or down steps past whole groups, or within one parent.
    getMoveGroups: () => {
      const { focusedTaskId } = useBulkSelectionStore.getState();
      return queuedProject.columns.map((column) => ({
        id: columnKey(column),
        taskIds: nesting.siblingIds(column, focusedTaskId),
      }));
    },
    project,
    resolveTaskProject: (taskId) => boardTaskProject(project, taskId),
    enabled: activeId === null,
    canMove: !disableDragDrop,
    onMove: (activeId, overId, expectedGroupId) =>
      queueBoardMove({ activeId, overId, expectedGroupId }),
  });

  const completeColumns = useMemo(
    () =>
      new Map(
        completeProject.columns.map((column) => [columnKey(column), column]),
      ),
    [completeProject.columns],
  );

  // Cross-project boards have no single project to load relations for.
  const { data: relations } = useGetProjectTaskRelations(
    onTaskStatusChange ? "" : project.id,
  );
  // The unfiltered project: a blocker hidden by a filter still blocks.
  const blockedTaskIds = useMemo(
    () => getBlockedTaskIds(relations ?? [], completeProject),
    [relations, completeProject],
  );

  if (!project?.columns) {
    return (
      <div className="flex h-full w-full flex-col bg-linear-to-b from-muted/25 to-background">
        <header className="mb-6 mt-6 space-y-6 shrink-0 px-6">
          <div className="flex items-center justify-between">
            <div className="w-48 h-8 bg-muted/50 rounded-md animate-pulse" />
          </div>
        </header>

        <div className="relative min-h-0 flex-1">
          <div className="flex h-full flex-1 gap-4 overflow-x-auto px-4 pb-4 md:px-5">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={`kanban-column-skeleton-${i}`}
                className="h-full min-w-[min(20rem,calc(100vw-4.5rem))] w-full flex-1 rounded-xl border border-border/70 bg-card"
              >
                <div className="px-4 py-3 flex items-center justify-between">
                  <div className="w-24 h-5 bg-muted/50 rounded animate-pulse" />
                  <div className="w-8 h-5 bg-muted/50 rounded animate-pulse" />
                </div>

                <div className="px-2 pb-4 flex flex-col gap-3 flex-1">
                  {[0, 1, 2].map((j) => (
                    <div
                      key={`kanban-task-skeleton-${j}`}
                      className="p-4 bg-card rounded-lg border border-border/50 animate-pulse"
                    >
                      <div className="space-y-3">
                        <div className="w-2/3 h-4 bg-muted/70 rounded" />
                        <div className="w-1/2 h-3 bg-muted/70 rounded" />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  const activeTask = activeId
    ? queuedProject.columns
        .flatMap((col) => col.tasks)
        .find((task) => task.id === activeId)
    : null;

  return (
    <BlockedTasksContext value={blockedTaskIds}>
      <DndContext
        sensors={sensors}
        accessibility={{
          screenReaderInstructions: {
            draggable: t("tasks:board.keyboardInstructions"),
          },
        }}
        collisionDetection={boardCollisionDetection}
        onDragStart={handleDragStart}
        onDragOver={handleDragOver}
        onDragEnd={handleDragEnd}
        onDragCancel={resetDrag}
      >
        <div
          className={cn("flex h-full w-full flex-col", {
            "bg-linear-to-b from-muted/20 to-background": !background,
          })}
        >
          <div
            className={cn(
              "min-h-0 flex-1 scroll-px-4 overflow-x-auto [-webkit-overflow-scrolling:touch]",
              // Snap whole columns into view on phones; off while dragging so it
              // doesn't fight dnd-kit's auto-scroll.
              activeId === null && "snap-x snap-mandatory sm:snap-none",
            )}
          >
            <div className="flex h-full min-w-max gap-4 px-4 py-4 md:px-5">
              <BoardNestingContext value={nesting.context}>
                {(dragPreview.preview ?? queuedProject).columns.map(
                  (column) => (
                    <div
                      key={columnKey(column)}
                      className="h-full max-w-96 min-w-[min(20rem,calc(100vw-4.5rem))] shrink-0 flex-1 snap-start"
                    >
                      <Column
                        workspaceId={project.workspaceId}
                        projectId={project.id}
                        column={column}
                        archiveTasks={
                          completeColumns.get(columnKey(column))?.tasks ??
                          column.tasks
                        }
                        activeTaskId={
                          activeId !== null &&
                          column.tasks.some((task) => task.id === activeId)
                            ? activeId.toString()
                            : null
                        }
                        sortHint={
                          columnKey(column) === sortHintColumnId &&
                          automaticSort
                            ? t("tasks:kanban.automaticallySortedHint", {
                                sort: sortFieldLabels[automaticSort],
                              })
                            : undefined
                        }
                        disableDragDrop={
                          disableDragDrop || ambiguous.has(column.slug)
                        }
                        disableSorting={isAutomaticallySorted}
                        disableCollectionActions={disableCollectionActions}
                        animateEntries={!isLoadingPages}
                        disableTaskCreation={disableTaskCreation}
                      />
                    </div>
                  ),
                )}
              </BoardNestingContext>
            </div>
          </div>
        </div>
        <DragOverlay
          dropAnimation={
            reduceMotion || disableDropAnimation ? null : dropAnimation
          }
        >
          {activeTask ? (
            <div className="rotate-1 scale-[1.03] shadow-lg transition-[rotate,scale] duration-150 ease-out starting:rotate-0 starting:scale-100 motion-reduce:transition-none">
              <div className="ring-2 ring-ring/35 rounded-lg">
                <TaskCardContent
                  task={activeTask}
                  isFinalColumn={activeIsFinal}
                  isBlocked={blockedTaskIds.has(activeTask.id)}
                  disableDragDrop
                  isDragging
                />
              </div>
            </div>
          ) : null}
        </DragOverlay>

        {!disableBulkActions && <BulkToolbar />}
      </DndContext>
    </BlockedTasksContext>
  );
}

export default KanbanBoard;
