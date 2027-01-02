import { eq } from "drizzle-orm";
import {
  detachedGithubIssueTable,
  type integrationTable,
} from "../../../database/schema";
import { type GitHubConfig, hasVerifiedGitHubBinding } from "../config";
import type { IntegrationTransaction } from "./integration-task-scope";

// Prefer the repository the task had an issue in, then the one that receives
// issues for new tasks.
export async function moveDestination(
  tx: IntegrationTransaction,
  taskId: string,
  connected: Array<typeof integrationTable.$inferSelect>,
) {
  if (connected.length < 2) return connected[0];
  const history = await tx
    .select({ repositoryId: detachedGithubIssueTable.repositoryId })
    .from(detachedGithubIssueTable)
    .where(eq(detachedGithubIssueTable.taskId, taskId));
  const candidates = [...connected]
    .sort(
      (a, b) =>
        a.createdAt.getTime() - b.createdAt.getTime() ||
        a.id.localeCompare(b.id),
    )
    .flatMap((row) => {
      try {
        const config = JSON.parse(row.config) as GitHubConfig;
        return row.isActive && hasVerifiedGitHubBinding(config)
          ? [{ row, config }]
          : [];
      } catch {
        return [];
      }
    });
  return (
    candidates.find(({ config }) =>
      history.some((item) => item.repositoryId === String(config.repositoryId)),
    ) ?? candidates.find(({ config }) => config.createIssues !== false)
  )?.row;
}
