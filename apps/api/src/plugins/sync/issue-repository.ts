import { and, eq, inArray, or, type SQL, sql } from "drizzle-orm";
import db from "../../database";
import {
  detachedGithubIssueTable,
  externalLinkTable,
  integrationTable,
  jobLeaseTable,
  taskTable,
} from "../../database/schema";
import type { IntegrationDatabase } from "../github/services/integration-task-scope";
import { exportIntentKey, issueCreationScope } from "./issue-creation-scope";

// A task has at most one issue per provider. Otherwise an issue opened in one
// repository would be mirrored into every other repository of the project.

type Repository = Pick<
  typeof integrationTable.$inferSelect,
  "id" | "projectId" | "type" | "config"
>;

/** Matches tasks whose issue is in another repository of the same provider. */
export function hasIssueElsewhere({
  id,
  projectId,
  type,
}: Omit<Repository, "config">) {
  return sql<boolean>`exists (
    select 1 from ${externalLinkTable} other_link
    join ${integrationTable} other_repository on other_repository.id = other_link.integration_id
    where other_link.task_id = ${taskTable.id}
      and other_link.resource_type = 'issue'
      and other_repository.project_id = ${projectId}
      and other_repository.type = ${type}
      and other_repository.id <> ${id}
  )`;
}

function detachedFrom(repository: Repository) {
  const { repositoryId } = JSON.parse(repository.config);
  return repository.type === "github" && repositoryId !== undefined
    ? sql<boolean>`exists (
        select 1 from ${detachedGithubIssueTable} earlier_issue
        where earlier_issue.task_id = ${taskTable.id}
          and earlier_issue.repository_id = ${String(repositoryId)}
      )`
    : sql<boolean>`false`;
}

/** Matches tasks without an issue that this repository may receive one for. */
export function mayReceiveIssue(repository: Repository) {
  const createIssues = JSON.parse(repository.config).createIssues !== false;
  const other = hasIssueElsewhere(repository);
  return createIssues
    ? sql<boolean>`not ${other}`
    : sql<boolean>`(not ${other} and ${detachedFrom(repository)})`;
}

function exportReceipt(repository: Repository, taskId: string) {
  return exportIntentKey(
    repository.id,
    taskId,
    issueCreationScope(
      repository.projectId,
      JSON.parse(repository.config),
      repository.type,
    ),
  );
}

/**
 * Decides whether this repository may receive the task's issue. Callers that
 * act on the answer must hold the task row lock.
 */
export async function canCreateIssue(
  taskId: string,
  integrationId: string,
  database: IntegrationDatabase = db,
) {
  const repository = await database.query.integrationTable.findFirst({
    where: eq(integrationTable.id, integrationId),
  });
  if (!repository) return false;
  const others = (
    await database.query.integrationTable.findMany({
      where: and(
        eq(integrationTable.projectId, repository.projectId),
        eq(integrationTable.type, repository.type),
      ),
    })
  ).filter((row) => row.id !== integrationId);
  const createIssues = JSON.parse(repository.config).createIssues !== false;
  if (createIssues && !others.length) return true;

  const matches = async (condition: SQL) => {
    const [task] = await database
      .select({ id: taskTable.id })
      .from(taskTable)
      .where(and(eq(taskTable.id, taskId), condition));
    return !!task;
  };
  if (await matches(hasIssueElsewhere(repository))) return false;
  if (await matches(detachedFrom(repository))) return true;

  const receipt = exportReceipt(repository, taskId);
  const claims = new Set<string>([receipt]);
  const earlierIssues: SQL[] = [];
  for (const other of others) {
    try {
      claims.add(exportReceipt(other, taskId));
      earlierIssues.push(detachedFrom(other));
    } catch {
      // A connection with unreadable settings never sent an issue.
    }
  }
  const receipts = await database
    .select({ name: jobLeaseTable.name })
    .from(jobLeaseTable)
    .where(inArray(jobLeaseTable.name, [...claims]));
  // An issue this repository was already asked to create must be recovered.
  if (receipts.some(({ name }) => name === receipt)) return true;
  if (!createIssues || receipts.length) return false;
  return !(earlierIssues.length && (await matches(or(...earlierIssues)!)));
}
