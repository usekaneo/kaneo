import { useTranslation } from "react-i18next";
import type Task from "@/types/task";
import { formatAssigneeNames } from "@/lib/format-assignee-names";
import { getTaskAssignees } from "@/lib/task-assignees";
import { AssigneeAvatars } from "../properties/assignee-avatars";
import SubtaskAssigneePopover from "../subtask-assignee-popover";

type ReferenceAssigneeButtonProps = {
  /** The task of this row. */
  task: Task;
  /** The tasks a change applies to: this one, or the whole selection. */
  tasks: Task[];
  workspaceId: string;
};

export function ReferenceAssigneeButton({
  task,
  tasks,
  workspaceId,
}: ReferenceAssigneeButtonProps) {
  const { t } = useTranslation();
  const assignees = getTaskAssignees(task);

  return (
    <SubtaskAssigneePopover tasks={tasks} workspaceId={workspaceId}>
      <button
        type="button"
        aria-label={
          formatAssigneeNames(assignees) ||
          t("tasks:popover.assignee.unassigned")
        }
        className="relative flex shrink-0 rounded-full outline-none before:absolute before:-inset-1 focus-visible:ring-2 focus-visible:ring-ring"
      >
        <AssigneeAvatars assignees={assignees} />
      </button>
    </SubtaskAssigneePopover>
  );
}
