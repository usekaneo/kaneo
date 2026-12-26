import { and, eq } from "drizzle-orm";
import db from "../../database";
import {
  integrationTable,
  projectTable,
  taskDescriptionNotificationTable as pending,
  taskTable,
} from "../../database/schema";
import { activeIntegrationCondition } from "../active-integration-condition";
import { getPlugin } from "../registry";
import { claimDescriptionNotifications } from "./claim";
import { descriptionHash, descriptionTarget } from "./target";

async function deliver(id: string, attempts: number) {
  const claim = and(eq(pending.id, id), eq(pending.attempts, attempts));
  const [row] = await db
    .select({
      notification: pending,
      newDescription: taskTable.description,
      projectId: integrationTable.projectId,
      workspaceId: projectTable.workspaceId,
      type: integrationTable.type,
      config: integrationTable.config,
    })
    .from(pending)
    .innerJoin(integrationTable, eq(integrationTable.id, pending.integrationId))
    .innerJoin(projectTable, eq(projectTable.id, integrationTable.projectId))
    .innerJoin(
      taskTable,
      and(
        eq(taskTable.id, pending.taskId),
        eq(taskTable.projectId, integrationTable.projectId),
      ),
    )
    .where(and(claim, activeIntegrationCondition()));

  const target = row && descriptionTarget(row);
  // Provider imports can replace the text without emitting a local edit.
  if (
    row &&
    target &&
    row.notification.baselineHash !== row.notification.descriptionHash &&
    target.destinationHash === row.notification.destinationHash &&
    descriptionHash(row.newDescription) === row.notification.descriptionHash
  ) {
    const { newDescription, projectId } = row;
    const { taskId, userId, oldDescription, integrationId } = row.notification;
    try {
      const handler = getPlugin(row.type)?.onTaskDescriptionChanged;
      if (!handler) throw new Error("Missing description notification handler");
      await handler(
        { taskId, projectId, userId, oldDescription, newDescription },
        { integrationId, projectId, config: target.config },
      );
    } catch {
      console.error("Description notification failed", {
        integrationId,
        attempts,
      });
      if (attempts < 3) return;
    }
  }
  await db.delete(pending).where(claim);
}

export async function deliverDescriptionNotifications() {
  const claims = await claimDescriptionNotifications();
  await Promise.all(
    claims.map(({ id, attempts }) =>
      deliver(id, attempts).catch(() => {
        // Database errors can include the task text or destination settings.
        console.error("Could not process a description notification");
      }),
    ),
  );
}
