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
import { Flag } from "lucide-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useReducedMotion } from "motion/react";
import { useTranslation } from "react-i18next";
import {
  columnKey,
  duplicateStatuses,
} from "@/components/kanban-board/column-key";
import { findTaskColumn } from "@/components/kanban-board/drag-preview/find-task-column";
import { moveBoardTask } from "@/components/kanban-board/move-task";
import { Button } from "@/components/ui/button";
import { priorityColorsTaskCard } from "@/constants/priority-colors";
import { useListTaskMove } from "@/hooks/mutations/task/use-list-task-move";
import useGetProjectTaskRelations from "@/hooks/queries/task-relation/use-get-project-task-relations";
import { useTaskViewShortcuts } from "@/components/project/task-view-keys/use-task-view-shortcuts";
import { useCollapsedSections } from "@/hooks/use-collapsed-sections";
import { cn } from "@/lib/cn";
import { boardTaskProject, findBoardTask } from "@/lib/board-task";
import { useBulkSelectionEnabled } from "@/hooks/use-bulk-selection-enabled";
import {
  readExpandedRows,
  writeExpandedRows,
} from "@/lib/expanded-rows-storage";
import { buildSubtaskChildren, flattenSubtaskRows } from "@/lib/subtask-tree";
import useBulkSelectionStore from "@/store/bulk-selection";
import type { ProjectWithTasks } from "@/types/project";
import BulkToolbar from "../bulk-selection/bulk-toolbar";
import { ArchiveTasksModal } from "../shared/modals/archive-tasks-modal";
import { useArchiveTasks } from "../shared/modals/use-archive-tasks";
import CreateTaskModal from "../shared/modals/create-task-modal";
import ListColumnSection from "./list-column-section";

type ListTask = ProjectWithTasks["columns"][number]["tasks"][number];
type ListColumn = ProjectWithTasks["columns"][number];

const VIRTUALIZE_AFTER = 60;

type ListViewProps = {
  project: ProjectWithTasks;
  /** Where nested subtasks are looked up; defaults to `project`. */
  subtaskSource?: ProjectWithTasks | null;
  completeProject?: ProjectWithTasks;
  disableDragDrop?: boolean;
  disableCollectionActions?: boolean;
  disableTaskCreation?: boolean;
  disableBulkActions?: boolean;
  /** Cross-project boards have no project relations to nest subtasks by. */
  disableSubtasks?: boolean;
  /** See KanbanBoard: cross-project boards only change a task's status. */
  onTaskStatusChange?: (task: ListTask, column: ListColumn) => void;
};

function ListView({
  project,
  subtaskSource,
  completeProject = project,
  disableDragDrop = false,
  disableCollectionActions = false,
  disableTaskCreation = false,
  disableBulkActions = false,
  disableSubtasks = false,
  onTaskStatusChange,
}: ListViewProps) {
  const { t } = useTranslation();
  const reduceMotion = useReducedMotion();
  const setAvailableTasks = useBulkSelectionStore(
    (state) => state.setAvailableTasks,
  );
  const clearFocus = useBulkSelectionStore((state) => state.clearFocus);
  // Keep the offset available when a short list grows, without a second
  // render on every short list just to register the scroll container.
  const shortScrollRef = useRef<HTMLDivElement>(null);
  const [scrollElement, setScrollElement] = useState<HTMLDivElement | null>(
    null,
  );
  const getScrollElement = useCallback(
    () => scrollElement ?? shortScrollRef.current,
    [scrollElement],
  );
  const [activeId, setActiveId] = useState<UniqueIdentifier | null>(null);
  const [overColumnId, setOverColumnId] = useState<string | null>(null);
  const { isExpanded, toggleSection, toggleAllSections } = useCollapsedSections(
    project.id,
    "list",
  );
  const [isTaskModalOpen, setIsTaskModalOpen] = useState(false);
  const [activeColumn, setActiveColumn] = useState<string | null>(null);
  const { openArchive, archiveModal } = useArchiveTasks(
    project,
    completeProject.columns,
    disableCollectionActions ||
      completeProject.id !== project.id ||
      completeProject.workspaceId !== project.workspaceId,
  );

  // isLoading rather than isPending: a disabled query is also pending, and an
  // empty project should not look like it is still fetching.
  const {
    data: relations,
    isLoading: relationsLoading,
    isError: relationsFailed,
    refetch: refetchRelations,
  } = useGetProjectTaskRelations(disableSubtasks ? "" : (project?.id ?? ""));

  const subtaskChildren = useMemo(
    () => buildSubtaskChildren(relations ?? []),
    [relations],
  );

  const tasksById = useMemo(() => {
    const index = new Map<
      string,
      ProjectWithTasks["columns"][number]["tasks"][number]
    >();
    for (const column of (subtaskSource ?? project)?.columns ?? []) {
      for (const task of column.tasks) {
        index.set(task.id, task);
      }
    }
    return index;
  }, [subtaskSource, project]);

  // Per browser and per project, and only a convenience: a row that cannot be
  // restored simply starts collapsed.
  const projectId = project?.id ?? "";
  const [expanded, setExpanded] = useState(() => ({
    projectId,
    rows: readExpandedRows(projectId),
  }));

  // The board route swaps this component's project rather than remounting it,
  // so a lazy initializer would keep the previous project's map and then save
  // it under the new project's key.
  if (expanded.projectId !== projectId) {
    setExpanded({ projectId, rows: readExpandedRows(projectId) });
  }

  const expandedTasks = expanded.rows;

  useEffect(() => {
    writeExpandedRows(projectId, expandedTasks);
  }, [projectId, expandedTasks]);

  // Collapsing removes the row rather than recording false, so the stored map
  // holds only expanded rows and does not grow with every row ever touched.
  const toggleTaskExpanded = useCallback((rowId: string) => {
    setExpanded((previous) => {
      const rows = { ...previous.rows };
      if (rows[rowId]) delete rows[rowId];
      else rows[rowId] = true;
      return { ...previous, rows };
    });
  }, []);

  const ambiguous = useMemo(
    () => duplicateStatuses(completeProject.columns),
    [completeProject.columns],
  );
  // Preserve existing collapsed preferences for ordinary, unique statuses.
  const sectionId = useCallback(
    (column: ProjectWithTasks["columns"][number]) =>
      ambiguous.has(column.slug) ? columnKey(column) : column.id,
    [ambiguous],
  );

  // Each section's rows, in the order they are shown, expanded subtasks
  // included. Built once per change and shared with the sections, so their
  // memoization holds. Nothing stays expanded while a drag is in flight.
  const rowsByColumn = useMemo(
    () =>
      new Map(
        (project?.columns ?? []).map((column) => [
          columnKey(column),
          flattenSubtaskRows({
            tasks: column.tasks,
            children: subtaskChildren,
            tasksById,
            isExpanded: (rowId) => !activeId && Boolean(expandedTasks[rowId]),
          }),
        ]),
      ),
    [project?.columns, subtaskChildren, tasksById, expandedTasks, activeId],
  );

  // Several short sections can add up to a long list in the same viewport.
  const windowed =
    [...rowsByColumn.values()].reduce((count, rows) => count + rows.length, 0) >
    VIRTUALIZE_AFTER;

  // Bulk actions stay per task, even when the list renders several rows for
  // it. Shift-click ranges use the first appearance in display order.
  const shownTaskIds = useCallback(
    (column: ProjectWithTasks["columns"][number]) => [
      ...new Set(
        (rowsByColumn.get(columnKey(column)) ?? []).map((row) => row.task.id),
      ),
    ],
    [rowsByColumn],
  );

  useEffect(() => {
    if (project?.columns) {
      const visibleTaskIds = project.columns
        .filter((column) => isExpanded(sectionId(column)))
        .flatMap(shownTaskIds);
      setAvailableTasks([...new Set(visibleTaskIds)]);
    }
  }, [project, isExpanded, setAvailableTasks, shownTaskIds, sectionId]);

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
        delay: disableDragDrop ? 999999 : 200,
        tolerance: 8,
      },
    }),
  );

  const handleDragStart = (event: DragStartEvent) => {
    if (disableDragDrop) return;
    setActiveId(event.active.id);
  };

  const handleDragOver = (event: DragOverEvent) => {
    const { over } = event;
    if (!over || !activeId) {
      setOverColumnId(null);
      return;
    }

    const target = findTaskColumn(project, over.id.toString());
    setOverColumnId(target ? columnKey(target) : null);
  };

  // The keyboard event can precede a queued move by several renders. Scroll
  // once when the optimistic board arrives, never for a remote reorder.
  const keyboardMove = useRef<string | null>(null);
  useLayoutEffect(() => {
    const id = keyboardMove.current;
    keyboardMove.current = null;
    if (!id || !windowed) return;
    const active = document.activeElement;
    if (active?.getAttribute("data-task-id") === id)
      active.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [project.columns, windowed]);

  const { moveTask: reorderTask, withPendingMoves } = useListTaskMove({
    projectId,
    completeProject,
    disabled: disableDragDrop,
    move: moveBoardTask,
    onKeyboardMove: (id) => {
      keyboardMove.current = id;
    },
  });
  const moveTask = (
    activeTaskId: string,
    overId: string,
    expectedGroupId?: string,
  ) => {
    if (!onTaskStatusChange) {
      reorderTask(activeTaskId, overId, expectedGroupId);
      return;
    }
    if (disableDragDrop) return;
    const task = findBoardTask(project, activeTaskId);
    const target = findTaskColumn(project, overId);
    if (task && target && target.slug !== task.status)
      onTaskStatusChange(task, target);
  };

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    setActiveId(null);
    setOverColumnId(null);
    if (over) moveTask(active.id.toString(), over.id.toString());
  };

  // Escape ends a drag without onDragEnd, so without this the dragged row
  // stays active: its children remain collapsed and the overlay lingers.
  const handleDragCancel = () => {
    setActiveId(null);
    setOverColumnId(null);
  };

  useTaskViewShortcuts({
    layout: "list",
    selection: useBulkSelectionStore,
    getGroups: () =>
      project.columns.map((column) => ({
        id: sectionId(column),
        taskIds: shownTaskIds(column),
        rows: (rowsByColumn.get(columnKey(column)) ?? []).map((row) => ({
          taskId: row.task.id,
          rowId: row.rowId,
        })),
        collapsed: !isExpanded(sectionId(column)),
      })),
    // A nested child moves in its own status group. Top-level shortcuts
    // should step past children that have no top-level row.
    getMoveGroups: () => {
      const { focusedTaskId, focusedTaskRowId } =
        useBulkSelectionStore.getState();
      const nested = focusedTaskRowId && focusedTaskRowId !== focusedTaskId;
      const source = nested && subtaskSource ? subtaskSource : project;
      return withPendingMoves(source).columns.map((column) => ({
        id: columnKey(column),
        taskIds: column.tasks.map((task) => task.id),
      }));
    },
    project,
    resolveTaskProject: (taskId) => boardTaskProject(project, taskId),
    enabled: activeId === null,
    canMove: !disableDragDrop,
    onMove: moveTask,
    onToggleGroup: toggleSection,
    onToggleAllGroups: () => toggleAllSections(project.columns.map(sectionId)),
  });

  const handleAddTask = useCallback((columnId: string) => {
    setIsTaskModalOpen(true);
    setActiveColumn(columnId);
  }, []);

  if (!project?.columns) {
    return null;
  }

  const activeTask = activeId
    ? project.columns
        ?.flatMap((col) => col.tasks)
        .find((task) => task.id === activeId)
    : null;

  return (
    <DndContext
      sensors={disableDragDrop ? [] : sensors}
      accessibility={{
        screenReaderInstructions: {
          draggable: t("tasks:board.keyboardInstructions"),
        },
      }}
      collisionDetection={closestCorners}
      onDragStart={handleDragStart}
      onDragOver={handleDragOver}
      onDragEnd={handleDragEnd}
      onDragCancel={handleDragCancel}
      modifiers={[snapCenterToCursor]}
    >
      <div
        ref={windowed ? setScrollElement : shortScrollRef}
        className="w-full h-full overflow-auto bg-muted/20"
      >
        {relationsFailed && (
          // Without relations every task renders as a top-level row, which
          // reads exactly like a project with no subtasks; this says it isn't.
          <div
            role="alert"
            className="flex items-center justify-between gap-3 border-b border-border/50 px-4 py-2 text-sm text-muted-foreground"
          >
            <span>{t("tasks:listView.subtasksLoadError")}</span>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void refetchRelations()}
            >
              {t("common:error.tryAgain")}
            </Button>
          </div>
        )}
        <div aria-busy={relationsLoading} className="divide-y divide-border/50">
          {project.columns.map((column) => (
            <ListColumnSection
              key={columnKey(column)}
              windowed={windowed}
              getScrollElement={getScrollElement}
              sectionId={sectionId(column)}
              disableDragDrop={disableDragDrop || ambiguous.has(column.slug)}
              column={column}
              projectSlug={project.slug ?? ""}
              isExpanded={isExpanded(sectionId(column))}
              showDropIndicator={
                Boolean(activeId) && overColumnId === columnKey(column)
              }
              disableCollectionActions={disableCollectionActions}
              disableTaskCreation={disableTaskCreation}
              onToggle={toggleSection}
              onAddTask={handleAddTask}
              onArchive={openArchive}
              rows={rowsByColumn.get(columnKey(column)) ?? []}
              onToggleTaskExpanded={toggleTaskExpanded}
              relationsLoading={relationsLoading}
              draggingTaskId={activeId === null ? null : String(activeId)}
            />
          ))}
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
                    {activeTask.projectSlug ?? project?.slug}-
                    {activeTask.number}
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
        projectId={project.id}
        onClose={() => setIsTaskModalOpen(false)}
        status={activeColumn ?? "done"}
      />
      <ArchiveTasksModal {...archiveModal} />

      {!disableBulkActions && <BulkToolbar />}
    </DndContext>
  );
}

export default ListView;
