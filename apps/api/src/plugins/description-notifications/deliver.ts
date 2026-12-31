import { and, eq } from "drizzle-orm";
import { safeErrorCode } from "../../admin/system/safe-error-code";
import db from "../../database";
import {
  integrationTable,
  projectTable,
  taskDescriptionNotificationTable as pending,
  taskTable,
} from "../../database/schema";
import { safeOutboundError } from "../../utils/outbound-request";
import { activeIntegrationCondition } from "../active-integration-condition";
import { getPlugin } from "../registry";
import { claimDescriptionNotifications } from "./claim";
import { descriptionHash, descriptionTarget } from "./target";

// Do not forward driver messages or query parameters to logs or monitoring.
function databaseFailure(
  phase: "claim" | "load" | "acknowledge",
  error: unknown,
) {
  const code = safeErrorCode(
    error instanceof Error ? (error.cause ?? error) : error,
  );
  console.error("Description notification database failure", {
    phase,
    code: /^(?:[0-9A-Z]{5}|ECONNRESET|ECONNREFUSED|ETIMEDOUT)$/.test(code)
      ? code
      : "UNKNOWN",
  });
  return false as const;
}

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
  let delivered = true;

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
    } catch (error) {
      delivered = false;
      console.error("Description notification failed", {
        integrationId,
        attempts,
        provider: row.type,
        error: safeOutboundError(error),
      });
      if (attempts < 3) return false;
    }
  }
  try {
    await db.delete(pending).where(claim);
    return delivered;
  } catch (error) {
    return databaseFailure("acknowledge", error);
  }
}

export async function deliverDescriptionNotifications() {
  const claims = await claimDescriptionNotifications().catch((error: unknown) =>
    databaseFailure("claim", error),
  );
  if (!claims) return { degraded: true };
  const outcomes = await Promise.all(
    claims.map(({ id, attempts }) =>
      deliver(id, attempts).catch((error: unknown) =>
        databaseFailure("load", error),
      ),
    ),
  );
  return { degraded: outcomes.includes(false) };
}
