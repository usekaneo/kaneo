import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import db from "../../database";
import {
  externalLinkTable,
  integrationTable,
  taskTable,
} from "../../database/schema";
import { publishEvent } from "../../events";
import { activeIntegrationCondition } from "../active-integration-condition";
import { getPlugin } from "../registry";
import { issueCreationScope } from "./issue-creation-scope";

async function recover(name: string, owner: string) {
  const [, integrationId, taskId, scope] = name.split(":");
  if (!integrationId || !taskId || !scope) return;
  const integration = await db.query.integrationTable.findFirst({
    where: and(
      eq(integrationTable.id, integrationId),
      activeIntegrationCondition(),
    ),
  });
  if (!integration) return;
  const { projectId, type } = integration;
  const config = JSON.parse(integration.config);
  if (
    !["github", "gitea", "gitlab"].includes(type) ||
    issueCreationScope(projectId, config, type) !== scope
  )
    return;
  const task = await db.query.taskTable.findFirst({
    where: and(eq(taskTable.id, taskId), eq(taskTable.projectId, projectId)),
  });
  if (!task || task.number === null) return;
  const plugin = getPlugin(type);
  if (!plugin?.onTaskCreated) return;

  // Use the ordinary create lease, authorization, scope and provider checks.
  // Recovery may only continue this exact receipt and cannot start a new one.
  const result = await plugin
    .onTaskCreated(
      {
        projectId,
        taskId,
        userId: task.userId ?? "",
        number: task.number,
        title: task.title,
        description: task.description,
        priority: task.priority,
        status: task.status,
      },
      {
        projectId,
        integrationId,
        config,
        expectedIssueReceipt: { name, owner },
      },
    )
    .then(
      () => "handled" as const,
      () => "failed" as const,
    );
  // Initialization can fail after the link commits. Still notify clients of
  // that link and report the failure without forwarding the provider error.
  const linked = await db.query.externalLinkTable.findFirst({
    columns: { id: true },
    where: and(
      eq(externalLinkTable.taskId, taskId),
      eq(externalLinkTable.integrationId, integrationId),
      eq(externalLinkTable.resourceType, "issue"),
    ),
  });
  if (linked) {
    await publishEvent("task.updated", { projectId, taskId });
    await publishEvent("project.updated", { projectId });
  }
  return result;
}

// A pending POST has no proof either way. Only a confirmed number or explicit
// rejection is recoverable. Rotate retry tokens so stale workers cannot send.
export async function replayIssueCreationReceipts() {
  const jobs = await db.execute<{ name: string; owner: string }>(sql`
    with due as (
      select j.name from job_lease j
      join integration i on i.id = split_part(j.name, ':', 2)
      join task t on t.id = split_part(j.name, ':', 3) and t.project_id = i.project_id
      where j.name like 'sync-export:%' and i.is_active
        and (j.owner ~ '^[1-9][0-9]*$' or j.owner = 'retry' or j.owner like 'retry:%')
        and j.expires_at <= timezone('UTC', clock_timestamp())
        and not exists (
          select 1 from job_lease
          where name = 'sync-create:' || i.id || ':' || t.id
            and expires_at > timezone('UTC', clock_timestamp())
        )
        and not exists (
          select 1 from external_link
          where task_id = t.id and integration_id = i.id and resource_type = 'issue'
        )
      order by j.expires_at, j.name limit 5 for update of j skip locked
    )
    update job_lease j
    set expires_at = timezone('UTC', clock_timestamp()) + interval '15 minutes',
        owner = case when j.owner like 'retry%' then ${"retry:" + randomUUID()} else j.owner end
    from due where j.name = due.name returning j.name, j.owner
  `);
  let degraded = false;
  for (const { name, owner } of jobs.rows) {
    try {
      if ((await recover(name, owner)) === "failed") degraded = true;
    } catch {
      degraded = true;
    }
  }
  return degraded;
}
