import { useQueryClient } from "@tanstack/react-query";
import {
  createFileRoute,
  retainSearchParams,
  useNavigate,
} from "@tanstack/react-router";
import { SquareKanbanIcon } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import BacklogListView from "@/components/backlog-list-view";
import { BacklogToolbarActions } from "@/components/backlog-list-view/backlog-toolbar-actions";
import ProjectLayout from "@/components/common/project-layout";
import PageTitle from "@/components/page-title";
import { BoardLoadError } from "@/components/project/board-load-error";
import { TaskDisplayOptions } from "@/components/project/display/task-display-options";
import { ActiveFiltersBar } from "@/components/project/task-filters/active-filters-bar";
import { ProjectToolbar } from "@/components/project/toolbar/project-toolbar";
import { TaskCount } from "@/components/project/toolbar/task-count";
import { useProjectTaskView } from "@/components/project/toolbar/use-project-task-view";
import { parseTaskLayout } from "@/components/project/views/project-views";
import { ConfirmDialog } from "@/components/settings/confirm-dialog";
import CreateTaskModal from "@/components/shared/modals/create-task-modal";
import TaskDetailsSheet from "@/components/task/task-details-sheet";
import { useBulkOperations } from "@/hooks/mutations/task/use-bulk-operations";
import { useGetTasks } from "@/hooks/queries/task/use-get-tasks";
import { useBoardSort } from "@/hooks/use-board-sort";
import { sortTasks } from "@/lib/sort-tasks";
import { countBacklogTasks } from "@/lib/task-filters/count-tasks";
import { toast } from "@/lib/toast";
import type { TaskLayout } from "@/store/user-preferences";
import type { ProjectWithTasks } from "@/types/project";

type BacklogSearchParams = {
  taskId?: string;
  returnTo?: TaskLayout;
};

export const Route = createFileRoute(
  "/_layout/_authenticated/dashboard/workspace/$workspaceId/project/$projectId/backlog",
)({
  component: RouteComponent,
  validateSearch: (search: Record<string, unknown>): BacklogSearchParams => ({
    taskId: typeof search.taskId === "string" ? search.taskId : undefined,
    returnTo: parseTaskLayout(search.returnTo),
  }),
  search: { middlewares: [retainSearchParams(["returnTo"])] },
});

function RouteComponent() {
  const { t } = useTranslation();
  const { projectId, workspaceId } = Route.useParams();
  const { taskId, returnTo } = Route.useSearch();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const {
    data: project,
    isError: backlogError,
    isSuccess: backlogLoaded,
    isFetching: backlogFetching,
    refetch: retryBacklog,
  } = useGetTasks(projectId);
  const [isTaskModalOpen, setIsTaskModalOpen] = useState(false);
  const [isMoveAllOpen, setIsMoveAllOpen] = useState(false);
  const { bulkChangeStatus, isChangingStatus } = useBulkOperations();
  const canMoveAll = backlogLoaded && !backlogFetching && !isChangingStatus;
  const { sort, setSort } = useBoardSort(projectId, "backlog");
  const view = useProjectTaskView({
    project,
    projectId,
    workspaceId,
    scope: "backlog",
  });
  const { filters } = view;

  const handleCloseTaskSheet = useCallback(() => {
    navigate({
      to: ".",
      search: {},
      replace: true,
    });
  }, [navigate]);

  const sortedProject = useMemo(() => {
    const filteredProject = filters.filteredProject;
    if (!filteredProject || sort.field === "position") return filteredProject;
    return {
      ...filteredProject,
      plannedTasks: sortTasks(filteredProject.plannedTasks || [], sort),
      archivedTasks: sortTasks(filteredProject.archivedTasks || [], sort),
    };
  }, [filters.filteredProject, sort]);

  const handleMoveAllPlannedToTodo = () => {
    if (!canMoveAll || !project) return;
    if (!project.plannedTasks.length) {
      toast.info(t("tasks:backlog.noTasksToMove"));
      return;
    }

    setIsMoveAllOpen(true);
  };

  const confirmMoveAllPlannedToTodo = async () => {
    if (!canMoveAll) return;
    setIsMoveAllOpen(false);
    const current = queryClient.getQueryData<ProjectWithTasks>([
      "tasks",
      projectId,
    ]);
    if (!current?.plannedTasks.length) return;

    try {
      const { updatedCount } = await bulkChangeStatus({
        taskIds: current.plannedTasks.map((task) => task.id),
        status: "to-do",
      });
      toast.success(
        t("tasks:backlog.moveAllSuccess", {
          count: updatedCount,
        }),
        { icon: SquareKanbanIcon },
      );
    } catch {
      toast.error(t("tasks:bulk.moveToBoardError"));
    }
  };

  return (
    <ProjectLayout
      projectId={projectId}
      workspaceId={workspaceId}
      activeView="backlog"
      tasksReturnTo={returnTo}
      toolbar={
        <ProjectToolbar
          view={view}
          actions={
            <BacklogToolbarActions
              onPlan={() => setIsTaskModalOpen(true)}
              onMoveAll={handleMoveAllPlannedToTodo}
              moveAllDisabled={!canMoveAll}
            />
          }
          display={
            <TaskDisplayOptions
              projectId={projectId}
              sort={sort}
              onSortChange={setSort}
              layout="rows"
            />
          }
        />
      }
      summary={
        <TaskCount
          shown={countBacklogTasks(filters.filteredProject)}
          total={countBacklogTasks(project)}
        />
      }
      filterBar={
        <ActiveFiltersBar
          subjects={view.subjects}
          onClear={filters.clearFilters}
          customFieldValues={filters.customFieldValues}
        />
      }
    >
      <PageTitle
        title={
          project
            ? t("tasks:backlog.pageTitle", { name: project.name })
            : undefined
        }
      />
      <div className="relative flex flex-col h-full min-h-0 overflow-hidden">
        <div className="flex-1 overflow-hidden bg-card h-full">
          {sortedProject ? (
            <BacklogListView
              key={projectId}
              project={sortedProject}
              disableDragDrop={!backlogLoaded || sort.field !== "position"}
            />
          ) : backlogError ? (
            <BoardLoadError
              isRetrying={backlogFetching}
              onRetry={() => void retryBacklog()}
            />
          ) : (
            <div className="delayed-reveal flex h-full items-center justify-center">
              <div className="text-center space-y-4">
                <div className="w-16 h-16 bg-muted rounded-lg animate-pulse mx-auto" />
                <div className="space-y-2">
                  <div className="w-48 h-4 bg-muted rounded animate-pulse mx-auto" />
                  <div className="w-64 h-3 bg-muted rounded animate-pulse mx-auto" />
                </div>
              </div>
            </div>
          )}
        </div>

        <CreateTaskModal
          open={isTaskModalOpen}
          projectId={projectId}
          onClose={() => setIsTaskModalOpen(false)}
          status="planned"
        />

        <ConfirmDialog
          open={isMoveAllOpen}
          onOpenChange={setIsMoveAllOpen}
          title={t("tasks:backlog.moveAllConfirm", {
            count: project?.plannedTasks.length ?? 0,
          })}
          confirmLabel={t("tasks:backlog.moveAll")}
          destructive={false}
          confirmDisabled={!canMoveAll || !project?.plannedTasks.length}
          onConfirm={confirmMoveAllPlannedToTodo}
        />

        <TaskDetailsSheet
          taskId={taskId}
          projectId={projectId}
          workspaceId={workspaceId}
          onClose={handleCloseTaskSheet}
        />
      </div>
    </ProjectLayout>
  );
}
