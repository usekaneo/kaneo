import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import type db from "../../database";
import { jobLeaseTable } from "../../database/schema";
import { issueCreationKey } from "./lease";
import { exportIntentKey, issueCreationScope } from "./issue-creation-scope";

type Database = Pick<typeof db, "execute">;
type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

export function creationHint(body: string | null) {
  return typeof body === "string"
    ? /(?:^|\r?\n\r?\n---\r?\n)<sub>Task: ([\w-]{1,128})<\/sub>\s*$/.exec(
        body,
      )?.[1]
    : undefined;
}

// A footer may be copied. It can delay an import but never establishes ownership.
// The integration lock serializes this recheck with the export's link commit.
export async function issueCreationPending(
  tx: Database,
  integrationId: string,
  taskId: string | undefined,
  scope: string,
  number: number,
) {
  const receipt = taskId ? exportIntentKey(integrationId, taskId, scope) : null;
  const lease = taskId ? issueCreationKey(integrationId, taskId) : null;
  // The provider may already show a different body. While a POST is on the
  // wire, defer new imports only in its binding. Once the number is known,
  // keep protecting that issue even if its footer was edited or removed.
  const pending = await tx.execute(sql`
    select 1 from job_lease j
    where (
      (
        starts_with(j.name, ${"sync-export:" + integrationId + ":"})
        and split_part(j.name, ':', 4) = ${scope}
        and (
          j.owner = ${String(number)}
          or (j.owner like 'pending:%' and (
            j.name = ${receipt}
            or exists (
              select 1 from job_lease active
              where active.name = ${"sync-create:" + integrationId + ":"} || split_part(j.name, ':', 3)
                and active.expires_at > timezone('UTC', clock_timestamp())
            )
          ))
        )
      )
      or (
        j.name = ${lease}
        and j.expires_at > timezone('UTC', clock_timestamp())
        and not exists (select 1 from job_lease where name = ${receipt})
      )
    ) and not exists (
      select 1 from external_link
      where task_id = split_part(j.name, ':', 3) and integration_id = ${integrationId}
        and resource_type = 'issue'
    )
    limit 1
  `);
  return !!pending.rowCount;
}

export type DeferredOpen = {
  id: string;
  integrationId: string;
  taskId?: string;
  workspaceId: string;
  scope: string;
  number: number;
};

type Binding = {
  id: string;
  type: string;
  projectId: string;
  config: string;
  project: { workspaceId: string };
};

export function matchesDeferredOpen(integration: Binding, job: DeferredOpen) {
  return (
    integration.id === job.integrationId &&
    integration.project.workspaceId === job.workspaceId &&
    issueCreationScope(
      integration.projectId,
      JSON.parse(integration.config),
      integration.type,
    ) === job.scope
  );
}

export async function deferBusyIssueOpen(
  tx: Transaction,
  integration: Binding,
  number: number,
  body: string | null,
) {
  const taskId = creationHint(body);
  const scope = issueCreationScope(
    integration.projectId,
    JSON.parse(integration.config),
    integration.type,
  );
  if (!(await issueCreationPending(tx, integration.id, taskId, scope, number)))
    return false;

  // Persist the verified binding and issue identity only. A replay fetches the
  // current state and applies the same permissions and filters as a new event.
  const owner = JSON.stringify({
    id: randomUUID(),
    integrationId: integration.id,
    taskId,
    workspaceId: integration.project.workspaceId,
    number,
    scope,
  } satisfies DeferredOpen);
  await tx
    .insert(jobLeaseTable)
    .values({
      name: `sync-open:${integration.id}:${number}`,
      owner,
      expiresAt: sql`timezone('UTC', clock_timestamp())`,
    })
    .onConflictDoUpdate({
      target: jobLeaseTable.name,
      set: { owner, expiresAt: sql`excluded.expires_at` },
    });
  return true;
}
