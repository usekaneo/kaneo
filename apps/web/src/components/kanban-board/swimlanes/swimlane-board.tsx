import { useDroppable } from "@dnd-kit/core";
import {
  SortableContext,
  type SortingStrategy,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { ChevronDown, ChevronRight, Plus, UserRound } from "lucide-react";
import { AnimatePresence, useReducedMotion } from "motion/react";
import { memo, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import CreateTaskModal from "@/components/shared/modals/create-task-modal";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { useWorkspacePermission } from "@/hooks/use-workspace-permission";
import { cn } from "@/lib/cn";
import { getInitials } from "@/lib/get-initials";
import { useBackgroundStore } from "@/store/background";
import type { ProjectWithTasks } from "@/types/project";
import { ColumnHeader } from "../column/column-header";
import DropzoneCard from "../column/dropzone-card";
import type { AssigneeSwimlane } from "./group-columns-by-assignee";
import { laneIdToAssigneeId, swimlaneCellId } from "./swimlane-id";

const keepOrder: SortingStrategy = () => null;

type SwimlaneCellProps = {
  laneId: string;
  column: ProjectWithTasks["columns"][number];
  activeTaskId: string | null;
  disableDragDrop: boolean;
  disableSorting: boolean;
  animateEntries: boolean;
  canCreate: boolean;
  onAddTask: (status: string, assigneeId: string) => void;
};

const SwimlaneCell = memo(function SwimlaneCell({
  laneId,
  column,
  activeTaskId,
  disableDragDrop,
  disableSorting,
  animateEntries,
  canCreate,
  onAddTask,
}: SwimlaneCellProps) {
  const { t } = useTranslation();
  const reduceMotion = Boolean(useReducedMotion());
  const { background } = useBackgroundStore();
  const { setNodeRef, isOver } = useDroppable({
    id: swimlaneCellId(laneId, column.id),
    data: { type: "swimlane-cell", laneId, column },
  });

  return (
    <div
      ref={setNodeRef}
      data-swimlane-cell={`${laneId}:${column.id}`}
      className={cn(
        "group/cell flex min-h-24 w-full min-w-[min(17.5rem,calc(100vw-3rem))] max-w-96 flex-1 shrink-0 flex-col rounded-xl p-1.5 transition-colors duration-150",
        background
          ? "border border-border/70 bg-background/85"
          : "bg-board-lane",
        isOver && "ring-2 ring-board-card-ring",
      )}
    >
      <SortableContext
        items={column.tasks}
        strategy={disableSorting ? keepOrder : verticalListSortingStrategy}
      >
        <div className="flex flex-1 flex-col gap-1.5">
          <AnimatePresence initial={false} mode="popLayout">
            {column.tasks.map((task) => (
              <DropzoneCard
                key={task.id}
                task={task}
                isActive={task.id === activeTaskId}
                animateEntry={animateEntries}
                reduceMotion={reduceMotion}
                disableDragDrop={disableDragDrop}
                isFinalColumn={column.isFinal}
              />
            ))}
          </AnimatePresence>
          {column.tasks.length === 0 && (
            <div className="flex flex-1 items-center justify-center py-3 text-[11px] text-muted-foreground/50">
              {t("tasks:kanban.noTasksInLane")}
            </div>
          )}
        </div>
      </SortableContext>
      {canCreate && (
        <button
          type="button"
          onClick={() => onAddTask(column.id, laneIdToAssigneeId(laneId))}
          className="mt-1 flex h-7 w-full cursor-pointer items-center justify-center gap-1 rounded-md text-xs text-muted-foreground opacity-0 transition-opacity hover:bg-accent/70 hover:text-foreground focus-visible:opacity-100 group-hover/cell:opacity-100"
          title={t("tasks:kanban.addTask")}
        >
          <Plus className="size-3.5" />
          <span>{t("tasks:kanban.addTask")}</span>
        </button>
      )}
    </div>
  );
});

type SwimlaneBoardProps = {
  project: ProjectWithTasks;
  completeProject: ProjectWithTasks;
  lanes: AssigneeSwimlane[];
  activeTaskId: string | null;
  disableDragDrop?: boolean;
  disableSorting?: boolean;
  disableCollectionActions?: boolean;
  animateEntries?: boolean;
};

export function SwimlaneBoard({
  project,
  completeProject,
  lanes,
  activeTaskId,
  disableDragDrop = false,
  disableSorting = false,
  disableCollectionActions = false,
  animateEntries = true,
}: SwimlaneBoardProps) {
  const { t } = useTranslation();
  const { canCreateTasks } = useWorkspacePermission();
  const canCreate = canCreateTasks();
  const [collapsedLanes, setCollapsedLanes] = useState<Record<string, boolean>>(
    {},
  );
  const [createTarget, setCreateTarget] = useState<{
    status: string;
    assigneeId: string;
  } | null>(null);

  const completeColumns = useMemo(
    () => new Map(completeProject.columns.map((column) => [column.id, column])),
    [completeProject.columns],
  );

  const allCollapsed =
    lanes.length > 0 && lanes.every((lane) => Boolean(collapsedLanes[lane.id]));

  const toggleLane = (laneId: string) => {
    setCollapsedLanes((prev) => ({ ...prev, [laneId]: !prev[laneId] }));
  };

  const toggleAllLanes = () => {
    if (allCollapsed) {
      setCollapsedLanes({});
      return;
    }
    setCollapsedLanes(Object.fromEntries(lanes.map((lane) => [lane.id, true])));
  };

  return (
    <>
      <div className="min-h-0 flex-1 overflow-auto px-4 pb-6 md:px-5">
        <div className="flex min-w-max flex-col gap-4">
          <div className="sticky top-0 z-20 -mx-4 border-border/70 border-b bg-background/95 px-4 pt-3 pb-2 backdrop-blur md:-mx-5 md:px-5">
            <div className="flex items-center gap-3">
              {project.columns.map((column) => (
                <div
                  key={column.id}
                  className="min-w-[min(17.5rem,calc(100vw-3rem))] max-w-96 flex-1 shrink-0 px-1.5"
                >
                  <ColumnHeader
                    projectId={project.id}
                    column={column}
                    archiveTasks={
                      completeColumns.get(column.id)?.tasks ?? column.tasks
                    }
                    disableCollectionActions={disableCollectionActions}
                  />
                </div>
              ))}
            </div>
            {lanes.length > 1 && (
              <div className="mt-1 flex justify-end">
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={toggleAllLanes}
                  className="h-6 text-[11px] text-muted-foreground"
                >
                  {allCollapsed
                    ? t("tasks:kanban.expandAllLanes")
                    : t("tasks:kanban.collapseAllLanes")}
                </Button>
              </div>
            )}
          </div>

          <div className="flex flex-col gap-5">
            {lanes.map((lane) => {
              const isCollapsed = Boolean(collapsedLanes[lane.id]);
              return (
                <section
                  key={lane.id}
                  aria-label={lane.name}
                  data-swimlane-id={lane.id}
                  className="flex flex-col gap-2"
                >
                  <button
                    type="button"
                    onClick={() => toggleLane(lane.id)}
                    aria-expanded={!isCollapsed}
                    aria-label={
                      isCollapsed
                        ? t("tasks:kanban.expandLane", { name: lane.name })
                        : t("tasks:kanban.collapseLane", { name: lane.name })
                    }
                    className="flex w-full cursor-pointer items-center rounded-lg border border-border/70 bg-card/90 px-2.5 py-1.5 text-left backdrop-blur transition-colors hover:bg-accent/50"
                  >
                    <span className="sticky left-2.5 flex items-center gap-2">
                      {isCollapsed ? (
                        <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />
                      ) : (
                        <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
                      )}

                      {!isCollapsed &&
                        (lane.isUnassigned ? (
                          <span className="flex size-5 shrink-0 items-center justify-center rounded-full border border-border border-dashed text-muted-foreground">
                            <UserRound className="size-3" />
                          </span>
                        ) : (
                          <Avatar className="size-5 shrink-0">
                            <AvatarImage
                              src={lane.image ?? ""}
                              alt={lane.name}
                            />
                            <AvatarFallback className="border border-border/30 text-[9px] font-medium">
                              {getInitials(lane.name)}
                            </AvatarFallback>
                          </Avatar>
                        ))}

                      <span className="truncate font-medium text-sm text-foreground">
                        {lane.name}
                      </span>

                      {!isCollapsed && (
                        <span className="rounded-full bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground tabular-nums">
                          {lane.totalCount}
                        </span>
                      )}
                    </span>
                  </button>

                  {!isCollapsed && (
                    <div className="flex items-stretch gap-3">
                      {lane.columns.map((column) => (
                        <SwimlaneCell
                          key={`${lane.id}:${column.id}`}
                          laneId={lane.id}
                          column={column}
                          activeTaskId={activeTaskId}
                          disableDragDrop={disableDragDrop}
                          disableSorting={disableSorting}
                          animateEntries={animateEntries}
                          canCreate={canCreate}
                          onAddTask={(status, assigneeId) =>
                            setCreateTarget({ status, assigneeId })
                          }
                        />
                      ))}
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        </div>
      </div>

      <CreateTaskModal
        open={createTarget !== null}
        onClose={() => setCreateTarget(null)}
        projectId={project.id}
        status={createTarget?.status}
        initialAssigneeId={createTarget?.assigneeId}
      />
    </>
  );
}
