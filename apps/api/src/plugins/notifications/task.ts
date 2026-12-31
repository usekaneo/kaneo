import { and, eq, sql } from "drizzle-orm";
import db from "../../database";
import {
  columnTable,
  projectTable,
  taskTable,
  userTable,
  workspaceTable,
} from "../../database/schema";

export async function getNotificationTask(
  taskId: string,
  projectId: string,
  userId: string | null,
) {
  const [task] = await db
    .select({
      id: taskTable.id,
      title: taskTable.title,
      number: taskTable.number,
      status: taskTable.status,
      priority: taskTable.priority,
      columnName: columnTable.name,
      projectId: projectTable.id,
      projectName: projectTable.name,
      workspaceId: workspaceTable.id,
      actorName: userTable.name,
    })
    .from(taskTable)
    .innerJoin(projectTable, eq(taskTable.projectId, projectTable.id))
    .innerJoin(workspaceTable, eq(projectTable.workspaceId, workspaceTable.id))
    .leftJoin(
      columnTable,
      and(
        eq(taskTable.columnId, columnTable.id),
        eq(columnTable.projectId, projectTable.id),
      ),
    )
    .leftJoin(userTable, userId ? eq(userTable.id, userId) : sql`false`)
    .where(and(eq(taskTable.id, taskId), eq(projectTable.id, projectId)))
    .limit(1);

  if (!task) return null;
  const clientUrl = process.env.KANEO_CLIENT_URL || "http://localhost:5173";
  const path = `/dashboard/workspace/${task.workspaceId}/project/${task.projectId}/task/${taskId}`;
  return { ...task, path, taskUrl: `${clientUrl}${path}` };
}

export type NotificationTask = NonNullable<
  Awaited<ReturnType<typeof getNotificationTask>>
>;
