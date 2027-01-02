import { and, asc, eq, gt } from "drizzle-orm";
import db from "../../database";
import {
  externalLinkTable,
  projectTable,
  taskTable,
} from "../../database/schema";
import { publishEvent } from "../../events";
import { detachedGithubTask } from "../github/services/detached-issue";
import { getPlugin } from "../registry";
import { canSyncTask } from "./eligibility";
import { issueSyncFailure } from "./issue-sync-failure";
import { getSyncIntegrations } from "./integrations";
import { mayReceiveIssue } from "./issue-repository";
import { readSyncRules } from "./rules";
import { outgoingPredicate } from "./task-predicate";
import { reconciliationPredicate } from "./reconciliation-predicate";

export async function reconcileTaskSync(
  projectId: string,
  taskId: string,
  onlyIntegrationId?: string,
  options?: {
    includeLegacyGithub?: boolean;
    restoreOnly?: boolean;
    expectedGithubRepositoryId?: number;
  },
) {
  const integrations = await getSyncIntegrations(
    projectId,
    onlyIntegrationId,
    options,
  );
  if (
    options?.expectedGithubRepositoryId !== undefined &&
    (integrations.length !== 1 ||
      integrations[0]?.type !== "github" ||
      integrations[0].parsedConfig.repositoryId !==
        options.expectedGithubRepositoryId)
  )
    return;
  if (
    await reconcileTaskWithIntegrations(
      projectId,
      taskId,
      integrations,
      options?.restoreOnly,
    )
  )
    await publishEvent("project.updated", { projectId });
}

async function reconcileTaskWithIntegrations(
  projectId: string,
  taskId: string,
  integrations: Awaited<ReturnType<typeof getSyncIntegrations>>,
  restoreOnly = false,
) {
  if (!integrations.length) return false;
  const links = () =>
    db.query.externalLinkTable.findMany({
      where: and(
        eq(externalLinkTable.taskId, taskId),
        eq(externalLinkTable.resourceType, "issue"),
      ),
      columns: { id: true, metadata: true },
      orderBy: (link, { asc }) => [asc(link.id)],
    });
  const before = await links();
  for (const integration of integrations) {
    try {
      const config = integration.parsedConfig;
      if (
        !(await canSyncTask(
          taskId,
          integration.id,
          undefined,
          integration.config,
          "restore-reservation",
        ))
      )
        continue;
      const plugin = getPlugin(integration.type);
      if (!plugin?.onTaskCreated) continue;
      const task = await db.query.taskTable.findFirst({
        where: and(
          eq(taskTable.id, taskId),
          eq(taskTable.projectId, projectId),
        ),
      });
      if (!task || task.number === null) continue;
      await plugin.onTaskCreated(
        {
          taskId: task.id,
          projectId,
          userId: task.userId ?? "",
          title: task.title,
          description: task.description,
          priority: task.priority,
          status: task.status,
          number: task.number,
        },
        {
          integrationId: integration.id,
          projectId,
          config,
          ...(restoreOnly ? { restoreOnly: true } : {}),
        },
      );
    } catch (error) {
      console.error("Task sync reconciliation failed", {
        ...issueSyncFailure(error, "task_reconciliation"),
        projectId,
        taskId,
        integrationId: integration.id,
      });
    }
  }
  if (JSON.stringify(before) !== JSON.stringify(await links())) {
    await publishEvent("task.updated", { projectId, taskId });
    return true;
  }
  return false;
}

export async function reconcileProjectSync(
  projectId: string,
  integrationId?: string,
) {
  const integrations = await getSyncIntegrations(projectId, integrationId, {
    includeLegacyGithub: true,
  });
  if (!integrations.length) return;
  const project = await db.query.projectTable.findFirst({
    where: eq(projectTable.id, projectId),
    columns: { workspaceId: true },
  });
  if (!project) return;
  let changed = false;
  try {
    for (const integration of integrations) {
      // Re-enabling a legacy connection may resume detached links. It must
      // never export unrelated existing tasks as a side effect.
      const { syncRules, repositoryId } = integration.parsedConfig;
      const restoreOnly = syncRules === undefined;
      if (restoreOnly && typeof repositoryId !== "number") continue;
      const scope = await outgoingPredicate(
        project.workspaceId,
        readSyncRules(integration.config)!.outgoing,
      );
      let cursor: string | undefined;
      for (;;) {
        const tasks = await db
          .select({ id: taskTable.id })
          .from(taskTable)
          .where(
            and(
              eq(taskTable.projectId, projectId),
              reconciliationPredicate(
                integration.id,
                scope.predicate,
                mayReceiveIssue(integration),
                restoreOnly
                  ? detachedGithubTask(Number(repositoryId))
                  : undefined,
              ),
              cursor ? gt(taskTable.id, cursor) : undefined,
            ),
          )
          .orderBy(asc(taskTable.id))
          .limit(50);
        if (!tasks.length) break;
        for (const task of tasks) {
          try {
            if (
              await reconcileTaskWithIntegrations(
                projectId,
                task.id,
                [integration],
                restoreOnly,
              )
            )
              changed = true;
          } catch (error) {
            console.error("Task sync reconciliation failed", {
              ...issueSyncFailure(error, "project_reconciliation"),
              projectId,
              taskId: task.id,
              integrationId: integration.id,
            });
          }
        }
        cursor = tasks.at(-1)?.id;
      }
    }
  } finally {
    if (changed) await publishEvent("project.updated", { projectId });
  }
}
