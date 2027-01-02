import { useState } from "react";
import { useTranslation } from "react-i18next";
import { OptionMenu } from "@/components/common/option-menu/option-menu";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { useUpdateTaskAssignee } from "@/hooks/mutations/task/use-update-task-assignee";
import useGetMembersOfProjects from "@/hooks/queries/workspace-users/use-get-members-of-projects";
import { useWorkspacePermission } from "@/hooks/use-workspace-permission";
import { getTaskAssigneeIds } from "@/lib/task-assignees";
import { toast } from "@/lib/toast";
import type Task from "@/types/task";
import { assigneeChange } from "./menus/assignee-change";
import { assigneeMenuOptions } from "./menus/assignee-menu-options";

type SubtaskAssigneePopoverProps = {
  tasks: Task[];
  workspaceId: string;
  children: React.ReactNode;
};

export default function SubtaskAssigneePopover({
  tasks,
  workspaceId,
  children,
}: SubtaskAssigneePopoverProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const { mutateAsync: updateTaskAssignee } = useUpdateTaskAssignee();
  const { data: members = [] } = useGetMembersOfProjects({
    workspaceId,
    projectIds: tasks.map((task) => task.projectId),
  });
  const { canAssignTasks } = useWorkspacePermission();

  if (!canAssignTasks()) return <>{children}</>;

  const idsByTask = tasks.map(getTaskAssigneeIds);
  const selectedIds = (idsByTask[0] ?? []).filter((id) =>
    idsByTask.every((ids) => ids.includes(id)),
  );

  const changeAssignee = async (value: string) => {
    if (!value) setOpen(false);
    const change = assigneeChange(value, selectedIds);
    try {
      await Promise.all(
        tasks.map((task) => updateTaskAssignee({ task, change })),
      );
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : t("tasks:popover.assignee.updateError"),
      );
    }
  };

  return (
    <Popover open={open} onOpenChange={setOpen} modal={false}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent className="w-60 p-0" align="start">
        <OptionMenu
          label={t("tasks:assignee.label")}
          placeholder={t("tasks:bulk.assigneePlaceholder")}
          options={assigneeMenuOptions(
            members,
            selectedIds,
            idsByTask.every((ids) => ids.length === 0),
            t("tasks:popover.assignee.unassigned"),
          )}
          onSelect={changeAssignee}
        />
      </PopoverContent>
    </Popover>
  );
}
