import { changeTaskAssignees } from "../assignees/change-task-assignees";
import type { AssigneeChange } from "../assignees/next-assignee-ids";
import { getProjectWorkspaceId } from "../../utils/assert-assignable-user";
import {
  publishTaskMutation,
  recordTaskMutation,
} from "./task-mutation-effects";
import { withLockedTask } from "./with-locked-task";

async function updateTaskAssignee({
  id,
  change,
  currentUserId,
}: {
  id: string;
  change: AssigneeChange;
  currentUserId: string;
}) {
  const { before, after, workspaceId } = await withLockedTask(
    id,
    async (tx, task) => {
      const changes = await changeTaskAssignees(
        tx,
        [task],
        await getProjectWorkspaceId(task.projectId, tx),
        change,
      );
      const {
        before,
        after,
        updatedAt = task.updatedAt,
      } = changes.get(id) ?? { before: [], after: [] };
      await recordTaskMutation(
        tx,
        { ...task, assignees: before },
        { assignees: after },
        currentUserId,
      );
      return {
        ...task,
        userId: after[0]?.id ?? null,
        updatedAt,
        assignees: after,
        previousAssignees: before,
      };
    },
  );
  const { previousAssignees, ...updatedTask } = after;

  await publishTaskMutation(
    { ...before, assignees: previousAssignees },
    updatedTask,
    currentUserId,
    { workspaceId, fields: ["assignees"] },
  );

  return updatedTask;
}

export default updateTaskAssignee;
