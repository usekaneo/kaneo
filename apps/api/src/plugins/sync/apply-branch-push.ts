import type { WebhookIntegration } from "./webhook-integration";
import type { ExternalActor } from "../../activity/external-actor";
import { publishEvent } from "../../events";
import {
  linkedTaskScope,
  withIntegrationTask,
} from "../github/services/integration-task-scope";
import { createOrUpdateExternalLink } from "../github/services/link-manager";
import {
  findTaskByNumber,
  isTaskInFinalState,
  updateTaskStatus,
} from "../github/services/task-service";
import { extractTaskNumberFromBranch } from "./branch-matcher";
import {
  resolveWorkflowColumnSlug,
  type WorkflowIntegrationType,
} from "./resolve-workflow-column";
import { queueStatusChange } from "./status-change";

type BranchPush = {
  provider: WorkflowIntegrationType;
  branch: string;
  url: string;
  actor?: ExternalActor;
  commit?: {
    id: string;
    message: string;
    timestamp?: string;
    author?: { name?: string };
  };
};

export async function applyBranchPush(
  integration: WebhookIntegration,
  { provider, branch, url, actor, commit }: BranchPush,
) {
  const { project, projectId } = integration;
  const number = extractTaskNumberFromBranch(
    branch,
    JSON.parse(integration.config),
    project.slug,
  );
  if (number === null || number < 1 || number > 2_147_483_647) return false;

  const match = await findTaskByNumber(projectId, number);
  if (!match) return false;

  await withIntegrationTask(
    match.id,
    integration,
    async (database, afterCommit) => {
      const task = await database.query.taskTable.findFirst({
        where: linkedTaskScope(match.id, projectId),
      });
      if (!task) return;
      const link = await createOrUpdateExternalLink(
        {
          taskId: task.id,
          integrationId: integration.id,
          resourceType: "branch",
          externalId: branch,
          url,
          title: branch,
          metadata: {
            lastCommit: commit
              ? {
                  sha: commit.id,
                  message: commit.message,
                  author: commit.author?.name,
                  timestamp: commit.timestamp,
                }
              : null,
          },
        },
        database,
      );

      const target = await resolveWorkflowColumnSlug(
        projectId,
        provider,
        "branch_push",
        null,
        database,
      );
      if (
        target &&
        task.status !== target &&
        (link.created || !(await isTaskInFinalState(task, database)))
      ) {
        const result = await updateTaskStatus(task.id, target, database, actor);
        queueStatusChange(afterCommit, result, project.workspaceId);
      }
      afterCommit(() =>
        publishEvent("task.updated", { projectId, taskId: task.id }),
      );
    },
    { type: provider, config: integration.config },
  );
  return true;
}
