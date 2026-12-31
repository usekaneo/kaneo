import { and, eq, sql } from "drizzle-orm";
import db from "../database";
import {
  projectTable,
  userTable,
  workspaceUserTable,
} from "../database/schema";
import createNotification from "../notification/controllers/create-notification";
import { parseMentionIds } from "../utils/parse-mentions";

export async function notifyDescriptionMentions({
  task,
  previousDescription,
  description,
  mentionerId,
}: {
  task: { id: string; projectId: string; title: string };
  previousDescription: string | null | undefined;
  description: string | null | undefined;
  mentionerId: string | undefined;
}) {
  const ids = parseMentionIds(description);
  if (!ids?.length) return;
  const before = parseMentionIds(previousDescription);
  if (!before) return;
  const previous = new Set(before);
  const added = ids.filter((id) => id !== mentionerId && !previous.has(id));
  if (!added.length) return;

  try {
    // Resolve untrusted IDs in one query. Each notification still checks
    // current project access and delivery preferences before persisting.
    const members = await db
      .selectDistinct({
        userId: workspaceUserTable.userId,
        name: userTable.name,
        workspaceId: projectTable.workspaceId,
      })
      .from(projectTable)
      .innerJoin(
        workspaceUserTable,
        eq(workspaceUserTable.workspaceId, projectTable.workspaceId),
      )
      .leftJoin(userTable, eq(userTable.id, mentionerId ?? ""))
      .where(
        and(
          eq(projectTable.id, task.projectId),
          sql`${workspaceUserTable.userId} = ANY(${sql.param(added)}::text[])`,
        ),
      );

    for (const member of members) {
      try {
        await createNotification({
          userId: member.userId,
          type: "task_mention",
          eventData: {
            taskTitle: task.title,
            mentionerName: member.name,
            projectId: task.projectId,
            workspaceId: member.workspaceId,
          },
          resourceId: task.id,
          resourceType: "task",
        });
      } catch (error) {
        console.error("Failed to create mention notification", {
          taskId: task.id,
          projectId: task.projectId,
          recipientId: member.userId,
          error: error instanceof Error ? error.constructor.name : typeof error,
        });
      }
    }
  } catch (error) {
    // The task has already committed. Retrying creation would duplicate it.
    console.error("Failed to look up task mention recipients", {
      taskId: task.id,
      projectId: task.projectId,
      error: error instanceof Error ? error.constructor.name : typeof error,
    });
  }
}
