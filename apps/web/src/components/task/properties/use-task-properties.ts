import { useGetColumns } from "@/hooks/queries/column/use-get-columns";
import useGetLabelsByTask from "@/hooks/queries/label/use-get-labels-by-task";
import useGetProject from "@/hooks/queries/project/use-get-project";
import useGetProjects from "@/hooks/queries/project/use-get-projects";
import useGetTask from "@/hooks/queries/task/use-get-task";
import { useGetActiveWorkspaceUsers } from "@/hooks/queries/workspace-users/use-get-active-workspace-users";
import { displayDueDate } from "@/lib/display-due-date";
import { useLocalDay } from "@/hooks/use-local-day";
import {
  getDueDateStatus,
  isTaskCompleted,
  resolveTaskColumn,
} from "@/lib/due-date-status";
import { getStatusDisplayLabel } from "@/lib/i18n/domain";

export function useTaskProperties(
  taskId: string,
  projectId: string,
  workspaceId: string,
) {
  const { data: task } = useGetTask(taskId);
  const { data: project } = useGetProject({ id: projectId, workspaceId });
  const { data: columns = [] } = useGetColumns(projectId);
  const { data: workspaceUsers } = useGetActiveWorkspaceUsers(workspaceId);
  const { data: labels = [] } = useGetLabelsByTask(taskId);
  const { data: workspaceProjects = [] } = useGetProjects({ workspaceId });

  const dueDate = displayDueDate(task);
  const today = useLocalDay(task?.dueDateTimeZone);
  const statusColumn = resolveTaskColumn(
    task?.status ?? "",
    columns,
    task?.columnId,
  );

  return {
    task,
    project,
    labels,
    status: {
      label: getStatusDisplayLabel(task?.status ?? "", statusColumn?.name),
      isFinal: statusColumn?.isFinal ?? false,
      icon: statusColumn?.icon,
    },
    assignee: workspaceUsers?.members?.find(
      (member) => member.userId === task?.userId,
    ),
    dueDate,
    dueStatus: getDueDateStatus(
      dueDate,
      isTaskCompleted(task?.status ?? "", columns, task?.columnId),
      today,
    ),
    canMoveTask:
      Boolean(task) &&
      workspaceProjects.some((project) => project.id !== task?.projectId),
  };
}
