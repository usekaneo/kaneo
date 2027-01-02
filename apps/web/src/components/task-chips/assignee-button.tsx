import { useTranslation } from "react-i18next";
import TaskAssigneePopover from "@/components/task/task-assignee-popover";
import { AssigneeAvatars } from "@/components/task/properties/assignee-avatars";
import { formatAssigneeNames } from "@/lib/format-assignee-names";
import { getTaskAssignees } from "@/lib/task-assignees";
import type Task from "@/types/task";
import { stopCardEvents } from "./stop-card-events";

type AssigneeButtonProps = {
  task: Task;
  workspaceId: string;
  avatarClassName?: string;
  avatarFallbackClassName?: string;
};

export function AssigneeButton({
  task,
  workspaceId,
  avatarClassName,
  avatarFallbackClassName,
}: AssigneeButtonProps) {
  const { t } = useTranslation();
  const assignees = getTaskAssignees(task);
  const label =
    formatAssigneeNames(assignees) || t("tasks:assignee.unassigned");

  return (
    <TaskAssigneePopover task={task} workspaceId={workspaceId}>
      <button
        type="button"
        aria-label={label}
        title={label}
        className="relative flex shrink-0 cursor-pointer rounded-full outline-none ring-offset-1 ring-offset-board-card transition-shadow before:absolute before:-inset-1 hover:ring-2 hover:ring-chip-border-hover focus-visible:ring-[3px] focus-visible:ring-board-card-ring data-popup-open:ring-2 data-popup-open:ring-chip-border-open"
        {...stopCardEvents}
      >
        <AssigneeAvatars
          assignees={assignees}
          className={avatarClassName}
          fallbackClassName={avatarFallbackClassName}
        />
      </button>
    </TaskAssigneePopover>
  );
}
