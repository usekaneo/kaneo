import { eq } from "drizzle-orm";
import db from "../database";
import { githubImportTable, type integrationTable } from "../database/schema";
import {
  defaultGitHubConfig,
  type GitHubConfig,
  hasVerifiedGitHubBinding,
} from "../plugins/github/config";
import { importProgress } from "./import-state";

export async function describeGithubIntegration(
  integration: typeof integrationTable.$inferSelect,
) {
  const config = JSON.parse(integration.config) as GitHubConfig;

  const run = await db.query.githubImportTable.findFirst({
    where: eq(githubImportTable.integrationId, integration.id),
  });

  return {
    ...(run && run.state.repositoryId === config.repositoryId
      ? { importProgress: importProgress(run.runId, run.state) }
      : {}),
    id: integration.id,
    projectId: integration.projectId,
    repositoryOwner: config.repositoryOwner,
    repositoryName: config.repositoryName,
    installationId: config.installationId,
    branchPattern: config.branchPattern || defaultGitHubConfig.branchPattern,
    commentTaskLinkOnGitHubIssue: config.commentTaskLinkOnGitHubIssue !== false,
    createIssues: config.createIssues !== false,
    isActive: integration.isActive && hasVerifiedGitHubBinding(config),
    requiresVerification: !hasVerifiedGitHubBinding(config),
    createdAt: integration.createdAt,
    updatedAt: integration.updatedAt,
  };
}
