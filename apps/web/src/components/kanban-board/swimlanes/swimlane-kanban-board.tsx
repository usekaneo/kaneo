import {
  DndContext,
  type DragEndEvent,
  type DragStartEvent,
  type UniqueIdentifier,
} from "@dnd-kit/core";
import { useIsFetching, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { QuickAssigneeMember } from "@/components/project/task-filters/quick-assignee-bar";
import { useTaskViewShortcuts } from "@/components/project/task-view-keys/use-task-view-shortcuts";
import { useReorderTasks } from "@/hooks/mutations/task/use-reorder-tasks";
import { useUpdateTaskAssignee } from "@/hooks/mutations/task/use-update-task-assignee";
import { markBoardCacheChanged } from "@/lib/board-cache-version";
import { cn } from "@/lib/cn";
import { toast } from "@/lib/toast";
import useBulkSelectionStore from "@/store/bulk-selection";
import type { ProjectWithTasks } from "@/types/project";
import BulkToolbar from "../../bulk-selection/bulk-toolbar";
import { BoardDragOverlay, useBoardShell } from "../board-shell";
import { useBoardMoveQueue } from "../use-board-move-queue";
import { groupColumnsByAssignee } from "./group-columns-by-assignee";
import { moveSwimlaneTask } from "./move-swimlane-task";
import { SwimlaneBoard } from "./swimlane-board";
import { swimlaneCollisionDetection } from "./swimlane-collision-detection";
import {
  laneIdToAssigneeId,
  parseSwimlaneCellId,
  swimlaneCellId,
} from "./swimlane-id";

type SwimlaneKanbanBoardProps = {
  project: ProjectWithTasks;
  completeProject?: ProjectWithTasks;
  disableDragDrop?: boolean;
  disableCollectionActions?: boolean;
  sortedByNumber?: boolean;
  sortedByPriority?: boolean;
  members?: QuickAssigneeMember[];
  selectedAssignees?: string[] | null;
  isAssigneeNegated?: boolean;
};

export function SwimlaneKanbanBoard({
  project,
  completeProject = project,
  disableDragDrop = false,
  disableCollectionActions = false,
  sortedByNumber = false,
  sortedByPriority = false,
  members = [],
  selectedAssignees = null,
  isAssigneeNegated = false,
}: SwimlaneKanbanBoardProps) {
  const isAutomaticallySorted = sortedByNumber || sortedByPriority;
  const queryClient = useQueryClient();
  const isFetching =
    useIsFetching({ queryKey: ["tasks", project.id], exact: true }) > 0;
  const isLoadingPages =
    isFetching && queryClient.getQueryData(["tasks", project.id]) === undefined;
  const [activeIsFinal, setActiveIsFinal] = useState<boolean | undefined>();
  const [activeId, setActiveId] = useState<UniqueIdentifier | null>(null);
  const [disableDropAnimation, setDisableDropAnimation] = useState(false);
  const { t } = useTranslation();
  const { mutateAsync: reorderAsync, isPending: isReordering } =
    useReorderTasks();
  const { mutateAsync: updateAssignee, isPending: isAssigning } =
    useUpdateTaskAssignee();
  const { background, sensors, activeTask } = useBoardShell({
    project,
    disableDragDrop,
    activeId,
  });

  const swimlanes = useMemo(
    () =>
      project?.columns
        ? groupColumnsByAssignee({
            columns: project.columns,
            members,
            unassignedLabel: t("tasks:assignee.unassigned"),
            unknownLabel: t("common:people.unknown"),
            selectedAssignees,
            isAssigneeNegated,
          })
        : [],
    [project, members, t, selectedAssignees, isAssigneeNegated],
  );

  const resolveSwimlaneTarget = (overId: string) => {
    const parsed = parseSwimlaneCellId(overId);
    if (parsed) {
      return {
        laneId: parsed.laneId,
        columnId: parsed.columnId,
        overTaskId: undefined as string | undefined,
      };
    }
    for (const lane of swimlanes) {
      for (const column of lane.columns) {
        if (column.tasks.some((task) => task.id === overId)) {
          return { laneId: lane.id, columnId: column.id, overTaskId: overId };
        }
      }
    }
    return null;
  };

  const commitMove = (
    movedTaskId: string,
    overId: string,
    onSettled: (failed?: boolean) => void,
  ) => {
    if (!project?.columns || disableDragDrop) {
      onSettled();
      return;
    }
    const canonical = queryClient.getQueryData<ProjectWithTasks>([
      "tasks",
      project.id,
    ]);
    const target = canonical ? resolveSwimlaneTarget(overId) : null;
    if (!canonical || !target) {
      onSettled();
      return;
    }

    const moved = moveSwimlaneTask({
      project: canonical,
      activeId: movedTaskId,
      targetColumnId: target.columnId,
      targetUserId: laneIdToAssigneeId(target.laneId),
      overTaskId: target.overTaskId,
      members,
      appendOnly: isAutomaticallySorted,
    });
    if (!moved || (!moved.tasks.length && !moved.assigneeChanged)) {
      onSettled();
      return;
    }
    for (const task of moved.tasks) {
      markBoardCacheChanged(queryClient, project.id, task.id);
    }
    if (moved.assigneeChanged) {
      markBoardCacheChanged(queryClient, project.id, movedTaskId);
    }
    queryClient.setQueryData(["tasks", project.id], moved.project);

    const runReorder = async () => {
      if (moved.tasks.length === 0) return false;
      try {
        await reorderAsync({
          projectId: project.id,
          tasks: moved.tasks,
          expectedTasks: moved.expectedTasks,
          previousBoard: canonical,
        });
        return false;
      } catch {
        return true;
      }
    };

    const runAssignee = async () => {
      if (!moved.assigneeChanged) return false;
      try {
        await updateAssignee({
          ...moved.movedTask,
          userId: moved.nextUserId || null,
        });
        return false;
      } catch {
        queryClient.setQueryData(["tasks", project.id], canonical);
        toast.error(t("tasks:update.error"));
        return true;
      }
    };

    void Promise.all([runReorder(), runAssignee()]).then(
      ([reorderFailed, assigneeFailed]) => {
        onSettled(reorderFailed || assigneeFailed);
      },
    );
  };

  const { queueMove } = useBoardMoveQueue({
    projectId: project.id,
    waiting: isReordering || isAssigning || isFetching,
    disabled: disableDragDrop,
    onMove: ({ activeId: movedId, overId }, onSettled) =>
      commitMove(movedId, overId, onSettled),
    onCancel: () => toast.error(t("tasks:board.reorderFailed")),
  });

  useTaskViewShortcuts({
    layout: "board",
    selection: useBulkSelectionStore,
    getGroups: () =>
      swimlanes.flatMap((lane) =>
        lane.columns.map((column) => ({
          id: swimlaneCellId(lane.id, column.id),
          taskIds: column.tasks.map((task) => task.id),
        })),
      ),
    project,
    enabled: activeId === null,
    canMove: !disableDragDrop,
    onMove: (movedId, overId) => queueMove({ activeId: movedId, overId }),
  });

  const handleDragStart = (event: DragStartEvent) => {
    setActiveId(event.active.id);
    setDisableDropAnimation(false);
    const isFinal = event.active.data?.current?.isFinalColumn;
    setActiveIsFinal(typeof isFinal === "boolean" ? isFinal : undefined);
  };

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    const movedId = active.id.toString();
    const overId = over?.id.toString();
    setDisableDropAnimation(Boolean(overId));
    setActiveId(null);
    if (!overId) return;
    queueMove({ activeId: movedId, overId });
  };

  return (
    <DndContext
      sensors={sensors}
      accessibility={{
        screenReaderInstructions: {
          draggable: t("tasks:board.keyboardInstructions"),
        },
      }}
      collisionDetection={swimlaneCollisionDetection}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragCancel={() => setActiveId(null)}
    >
      <div
        className={cn("flex h-full w-full flex-col", {
          "bg-linear-to-b from-muted/20 to-background": !background,
        })}
      >
        <SwimlaneBoard
          project={project}
          completeProject={completeProject}
          lanes={swimlanes}
          activeTaskId={activeId ? activeId.toString() : null}
          disableDragDrop={disableDragDrop}
          disableSorting={isAutomaticallySorted}
          disableCollectionActions={disableCollectionActions}
          animateEntries={!isLoadingPages}
        />
      </div>
      <BoardDragOverlay
        activeTask={activeTask}
        activeIsFinal={activeIsFinal}
        disableDropAnimation={disableDropAnimation}
      />
      <BulkToolbar />
    </DndContext>
  );
}
