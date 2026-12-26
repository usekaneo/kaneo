import { and, eq, inArray, sql } from "drizzle-orm";
import type db from "../../database";
import {
  integrationTable,
  projectTable,
  taskDescriptionNotificationTable as pending,
} from "../../database/schema";
import { activeIntegrationCondition } from "../active-integration-condition";
import type { TaskDescriptionChangedEvent } from "../types";
import {
  descriptionHash,
  descriptionNotificationTypes,
  descriptionTarget,
} from "./target";

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

// The task row is still locked. Concurrent saves therefore replace pending
// work in commit order, even when their event handlers run out of order.
export async function enqueueDescriptionNotifications(
  tx: Transaction,
  event: TaskDescriptionChangedEvent,
) {
  const integrations = await tx
    .select({
      id: integrationTable.id,
      type: integrationTable.type,
      config: integrationTable.config,
      projectId: integrationTable.projectId,
      workspaceId: projectTable.workspaceId,
    })
    .from(integrationTable)
    .innerJoin(projectTable, eq(projectTable.id, integrationTable.projectId))
    .where(
      and(
        eq(integrationTable.projectId, event.projectId),
        inArray(integrationTable.type, descriptionNotificationTypes),
        activeIntegrationCondition(),
      ),
    )
    .for("key share", { of: integrationTable });
  const targets = integrations.flatMap((integration) => {
    const target = descriptionTarget(integration);
    if (!target) return [];
    return [
      {
        integrationId: integration.id,
        destinationHash: target.destinationHash,
        oldDescription:
          integration.type === "generic-webhook" ? event.oldDescription : null,
      },
    ];
  });
  if (!targets.length) return;

  const hash = descriptionHash(event.newDescription);
  const baselineHash = descriptionHash(event.oldDescription);
  const continuesBurst = sql`${pending.attempts} = 0
    and ${pending.destinationHash} = excluded.destination_hash
    and ${pending.descriptionHash} = excluded.baseline_hash`;
  await tx
    .insert(pending)
    .values(
      targets.map((target) => ({
        ...target,
        taskId: event.taskId,
        userId: event.userId,
        baselineHash,
        descriptionHash: hash,
        dueAt: sql`timezone('UTC', statement_timestamp()) + interval '10 seconds'`,
      })),
    )
    .onConflictDoUpdate({
      target: [pending.taskId, pending.integrationId],
      set: {
        // A send already in flight must not acknowledge the replacement.
        id: sql`excluded.id`,
        attempts: 0,
        dueAt: sql`excluded.due_at`,
        userId: sql`excluded.user_id`,
        destinationHash: sql`excluded.destination_hash`,
        descriptionHash: sql`excluded.description_hash`,
        baselineHash: sql`case when ${continuesBurst}
          then ${pending.baselineHash} else excluded.baseline_hash end`,
        oldDescription: sql`case when ${continuesBurst}
          then ${pending.oldDescription}
          else excluded.old_description end`,
      },
    });
}
