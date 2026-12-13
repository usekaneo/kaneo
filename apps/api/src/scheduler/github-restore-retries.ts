import { and, asc, eq, sql } from "drizzle-orm";
import db from "../database";
import {
  githubRestoreRetryTable,
  integrationTable,
  taskTable,
} from "../database/schema";
import { publishEvent } from "../events";
import { activeIntegrationCondition } from "../plugins/active-integration-condition";
import {
  hasVerifiedGitHubBinding,
  type GitHubConfig,
} from "../plugins/github/config";
import { getGithubApp } from "../plugins/github/utils/github-app";
import { handleTaskCreated } from "../plugins/github/events/task-created";
import { deleteGithubRestoreRetry } from "../plugins/github/services/restore-retry-store";
import { withJobLease } from "./leader-lock";

export async function replayGithubRestoreRetries() {
  return withJobLease(
    "github-restore-retries",
    async () => {
      if (!getGithubApp()) return { degraded: false };
      const deadline = Date.now() + 45_000;
      let degraded = false;
      const rows = await db
        .select()
        .from(githubRestoreRetryTable)
        .where(
          sql`${githubRestoreRetryTable.dueAt} <= timezone('UTC', clock_timestamp())`,
        )
        .orderBy(asc(githubRestoreRetryTable.dueAt))
        .limit(20);
      for (const row of rows) {
        if (Date.now() >= deadline) break;
        try {
          const [integration] = await db
            .select()
            .from(integrationTable)
            .where(
              and(
                eq(integrationTable.id, row.integrationId),
                eq(integrationTable.projectId, row.projectId),
                eq(integrationTable.type, "github"),
                activeIntegrationCondition(),
              ),
            );
          const task = await db.query.taskTable.findFirst({
            where: and(
              eq(taskTable.id, row.taskId),
              eq(taskTable.projectId, row.projectId),
            ),
          });
          if (!integration || !task || task.number === null) {
            await deleteGithubRestoreRetry(row);
            continue;
          }
          let config: GitHubConfig;
          try {
            config = JSON.parse(integration.config) as GitHubConfig;
          } catch {
            await deleteGithubRestoreRetry(row);
            continue;
          }
          if (
            !config ||
            !hasVerifiedGitHubBinding(config) ||
            String(config.repositoryId) !== row.repositoryId
          ) {
            await deleteGithubRestoreRetry(row);
            continue;
          }
          await handleTaskCreated(
            {
              taskId: task.id,
              projectId: task.projectId,
              userId: task.userId ?? "",
              title: task.title,
              description: task.description,
              priority: task.priority,
              status: task.status,
              number: task.number,
            },
            {
              integrationId: integration.id,
              projectId: task.projectId,
              config,
            },
            row,
          );
          const current = await db.query.taskTable.findFirst({
            where: and(
              eq(taskTable.id, row.taskId),
              eq(taskTable.projectId, row.projectId),
            ),
            columns: { id: true },
          });
          if (current) {
            await publishEvent("task.updated", {
              projectId: row.projectId,
              taskId: row.taskId,
            });
            await publishEvent("project.updated", { projectId: row.projectId });
          }
        } catch (error) {
          degraded = true;
          console.error("GitHub restoration retry failed", {
            taskId: row.taskId,
            integrationId: row.integrationId,
            error,
          });
        }
      }
      return { degraded };
    },
    () => ({ degraded: false }),
  );
}
