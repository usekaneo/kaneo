import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import db from "../../../database";
import { githubRestoreRetryTable } from "../../../database/schema";
import type { PluginContext, TaskCreatedEvent } from "../../types";
import type { GitHubConfig } from "../config";

export type GithubRestoreRetry = typeof githubRestoreRetryTable.$inferSelect;

export async function findGithubRestoreRetry(
  taskId: string,
  integrationId: string,
) {
  const [row] = await db
    .select()
    .from(githubRestoreRetryTable)
    .where(
      and(
        eq(githubRestoreRetryTable.taskId, taskId),
        eq(githubRestoreRetryTable.integrationId, integrationId),
      ),
    );
  return row;
}

export async function deleteGithubRestoreRetry(row: GithubRestoreRetry) {
  await db
    .delete(githubRestoreRetryTable)
    .where(
      and(
        eq(githubRestoreRetryTable.taskId, row.taskId),
        eq(githubRestoreRetryTable.integrationId, row.integrationId),
        eq(githubRestoreRetryTable.revision, row.revision),
      ),
    );
}

export async function saveGithubRestoreRetry(
  event: TaskCreatedEvent,
  context: PluginContext,
  wait: number,
  attempt: number,
) {
  const config = context.config as GitHubConfig;
  const values = {
    taskId: event.taskId,
    integrationId: context.integrationId,
    projectId: context.projectId,
    repositoryId: String(config.repositoryId),
    dueAt: sql`timezone('UTC', clock_timestamp()) + ${wait} * interval '1 millisecond'`,
    attempt,
    revision: randomUUID(),
  };
  await db
    .insert(githubRestoreRetryTable)
    .values(values)
    .onConflictDoUpdate({
      target: [
        githubRestoreRetryTable.taskId,
        githubRestoreRetryTable.integrationId,
      ],
      set: {
        projectId: values.projectId,
        repositoryId: values.repositoryId,
        dueAt: values.dueAt,
        attempt: values.attempt,
        revision: values.revision,
      },
    });
}
