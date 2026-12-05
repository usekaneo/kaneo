import { and, eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { milestoneTable, taskTable } from "../../database/schema";
import { publishTaskMilestoneChanged } from "../publish-task-milestone-changed";
import { withLockedTask } from "./with-locked-task";

async function updateTaskMilestone({
  id,
  milestoneId,
  currentUserId,
}: {
  id: string;
  milestoneId: string | null;
  currentUserId: string;
}) {
  const { before, after, workspaceId } = await withLockedTask(
    id,
    async (tx, task) => {
      if (milestoneId) {
        const [milestone] = await tx
          .select({ id: milestoneTable.id })
          .from(milestoneTable)
          .where(
            and(
              eq(milestoneTable.id, milestoneId),
              eq(milestoneTable.projectId, task.projectId),
            ),
          )
          .for("share");
        if (!milestone) {
          throw new HTTPException(400, {
            message: "The milestone does not belong to the task's project",
          });
        }
      }

      const [updated] = await tx
        .update(taskTable)
        .set({ milestoneId })
        .where(eq(taskTable.id, id))
        .returning();
      if (!updated) {
        throw new HTTPException(500, {
          message: "Failed to update task milestone",
        });
      }
      return updated;
    },
  );

  await publishTaskMilestoneChanged(before, after, {
    workspaceId,
    userId: currentUserId,
  });

  return after;
}

export default updateTaskMilestone;
