import { TaskShortcuts } from "@/components/task/task-shortcuts";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import TaskLayout from "@/components/common/task-layout";
import PageTitle from "@/components/page-title";
import TaskDeleteDialog from "@/components/task/task-delete-dialog";
import TaskDetailsContent from "@/components/task/task-details-content";
import { TaskHeaderActions } from "@/components/task/header/task-header-actions";
import { PropertiesRail } from "@/components/task/properties/properties-rail";
import { PropertyChips } from "@/components/task/properties/property-chips";
import {
  TaskDetailsSkeleton,
  TaskPropertiesRailSkeleton,
} from "@/components/task/task-page-skeleton";
import { AlertDialogCreateHandle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import useGetActivitiesByTaskId from "@/hooks/queries/activity/use-get-activities-by-task-id";
import useGetProject from "@/hooks/queries/project/use-get-project";
import useGetTask from "@/hooks/queries/task/use-get-task";

export const Route = createFileRoute(
  "/_layout/_authenticated/dashboard/workspace/$workspaceId/project/$projectId/task/$taskId_",
)({
  component: RouteComponent,
});

function RouteComponent() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { projectId, workspaceId, taskId } = Route.useParams();
  const {
    data: task,
    isLoading: isTaskLoading,
    isFetching: isTaskFetching,
    isError: isTaskError,
  } = useGetTask(taskId);
  const taskWorkspaceId =
    task && "workspaceId" in task && typeof task.workspaceId === "string"
      ? task.workspaceId
      : workspaceId;
  const moved =
    !!task &&
    task.id === taskId &&
    !isTaskError &&
    (task.projectId !== projectId || taskWorkspaceId !== workspaceId);
  useEffect(() => {
    // A provider comment may still point at an earlier project. Only redirect
    // after the current task request has confirmed access and its new location.
    if (!moved || isTaskFetching || !task?.projectId) return;
    void navigate({
      to: "/dashboard/workspace/$workspaceId/project/$projectId/task/$taskId",
      params: {
        workspaceId: taskWorkspaceId,
        projectId: task.projectId,
        taskId,
      },
      replace: true,
    });
  }, [
    moved,
    isTaskFetching,
    navigate,
    task?.projectId,
    taskWorkspaceId,
    taskId,
  ]);
  const { data: project, isLoading: isProjectLoading } = useGetProject({
    id: projectId,
    workspaceId,
  });
  const { isLoading: isActivitiesLoading } = useGetActivitiesByTaskId(taskId);
  const [isShikiReady, setIsShikiReady] = useState(false);
  const [deleteHandle] = useState(() => AlertDialogCreateHandle());
  useEffect(() => {
    let mounted = true;

    void import("@/lib/shiki-highlighter")
      .then(({ getSharedShikiHighlighter }) => getSharedShikiHighlighter())
      .then(() => {
        if (!mounted) return;
        setIsShikiReady(true);
      })
      .catch((err) => {
        console.error("Failed to initialize Shiki highlighter:", err);
        if (!mounted) return;
        // Render the task view without syntax highlighting rather than
        // leaving the page stuck in a permanent loading state.
        setIsShikiReady(true);
      });

    return () => {
      mounted = false;
    };
  }, []);

  const isLoading =
    moved ||
    isTaskLoading ||
    isProjectLoading ||
    isActivitiesLoading ||
    !isShikiReady;

  const handleDeleted = () => {
    navigate({
      to: "/dashboard/workspace/$workspaceId/project/$projectId/board",
      params: { workspaceId, projectId },
      replace: true,
    });
  };

  return (
    <TaskLayout
      taskId={taskId}
      projectId={projectId}
      workspaceId={workspaceId}
      headerActions={
        !isLoading && !isTaskError && task ? (
          <TaskHeaderActions
            taskId={taskId}
            projectId={projectId}
            workspaceId={workspaceId}
            deleteHandle={deleteHandle}
          />
        ) : null
      }
      rail={
        isLoading ? (
          <TaskPropertiesRailSkeleton />
        ) : isTaskError || !task ? null : (
          <PropertiesRail
            key={taskId}
            taskId={taskId}
            projectId={projectId}
            workspaceId={workspaceId}
            className="w-80 shrink-0"
          />
        )
      }
    >
      <PageTitle
        title={
          isLoading
            ? t("tasks:common.loadingTask")
            : isTaskError || !task
              ? t("tasks:common.taskNotFound")
              : project
                ? `${project.slug}-${task.number} ${task.title}`
                : undefined
        }
      />
      {!isLoading && !isTaskError && task && (
        <TaskShortcuts
          taskId={taskId}
          projectId={projectId}
          workspaceId={workspaceId}
        />
      )}
      {!isLoading && !isTaskError && task && (
        <TaskDeleteDialog
          handle={deleteHandle}
          taskId={taskId}
          onDeleted={handleDeleted}
        />
      )}
      {isLoading ? (
        <TaskDetailsSkeleton />
      ) : isTaskError || !task ? (
        <div className="flex h-full flex-col items-center justify-center gap-4 px-4 py-12 text-center">
          <h1 className="text-2xl font-bold">
            {t("tasks:common.taskNotFound")}
          </h1>
          <p className="text-muted-foreground max-w-md">
            {t("tasks:common.taskNotFoundDescription", {
              defaultValue:
                "The task you are looking for does not exist or has been deleted.",
            })}
          </p>
          <Button
            variant="outline"
            onClick={() =>
              navigate({
                to: "/dashboard/workspace/$workspaceId/project/$projectId/board",
                params: { workspaceId, projectId },
              })
            }
          >
            {t("navigation:sidebar.backToBoard", {
              defaultValue: "Back to board",
            })}
          </Button>
        </div>
      ) : (
        <TaskDetailsContent
          key={taskId}
          taskId={taskId}
          projectId={projectId}
          workspaceId={workspaceId}
          variant="page"
          className="mx-auto w-full max-w-2xl px-4 pt-6 pb-16 sm:px-6 xl:pt-12 xl:pb-20"
          properties={
            <PropertyChips
              taskId={taskId}
              projectId={projectId}
              workspaceId={workspaceId}
              className="pb-5 lg:hidden"
            />
          }
        />
      )}
    </TaskLayout>
  );
}
