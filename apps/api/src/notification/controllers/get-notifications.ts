import { and, desc, eq, getTableColumns, sql } from "drizzle-orm";
import db from "../../database";
import {
  notificationTable,
  projectTable,
  taskTable,
} from "../../database/schema";
import type { PermissionMap } from "../../utils/role-permissions";
import { notificationReadAccess } from "../resource-access";
import { notificationWorkspaceFilter } from "../workspace-filter";

async function getNotifications(
  userId: string,
  workspaceId?: string,
  apiKeyPermissions?: PermissionMap | null,
) {
  const access = await notificationReadAccess(
    userId,
    notificationTable.resourceId,
    notificationTable.resourceType,
    apiKeyPermissions,
    workspaceId,
  );

  // Filter before the limit so hidden rows never displace visible ones.
  const page = db
    .select({ notification: getTableColumns(notificationTable) })
    .from(notificationTable)
    .where(
      and(
        eq(notificationTable.userId, userId),
        notificationWorkspaceFilter(workspaceId),
        access,
      ),
    )
    .orderBy(desc(notificationTable.createdAt))
    .limit(50)
    .as("inbox_page");

  // Keep the lookup per row. A hash join can reorder rows with tied timestamps.
  const taskLocation = db
    .select({
      projectId: projectTable.id,
      workspaceId: projectTable.workspaceId,
    })
    .from(taskTable)
    .innerJoin(projectTable, eq(taskTable.projectId, projectTable.id))
    .where(
      and(
        eq(page.notification.resourceId, taskTable.id),
        eq(page.notification.resourceType, "task"),
      ),
    )
    .limit(1)
    .as("task_location");

  const rows = await db
    .select({
      notification: page.notification,
      projectId: taskLocation.projectId,
      workspaceId: taskLocation.workspaceId,
    })
    .from(page)
    .leftJoinLateral(taskLocation, sql`true`)
    .orderBy(desc(page.notification.createdAt));

  return rows.map(({ notification, projectId, workspaceId }) => {
    if (!projectId && !workspaceId) {
      return notification;
    }

    const existing =
      notification.eventData &&
      typeof notification.eventData === "object" &&
      !Array.isArray(notification.eventData)
        ? (notification.eventData as Record<string, unknown>)
        : {};

    return {
      ...notification,
      eventData: {
        ...existing,
        projectId: projectId ?? existing.projectId ?? null,
        workspaceId: workspaceId ?? existing.workspaceId ?? null,
      },
    };
  });
}

export default getNotifications;
