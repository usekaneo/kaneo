import type { GitHubWebhookSender } from "../utils/webhook-actor";
import {
  assertAssetsAvailable,
  extractAssetIds,
} from "../../../storage/cleanup-assets";
import { withIntegrationLink } from "../services/with-integration-link";
import { activityTable } from "../../../database/schema";
import { findExternalLink } from "../services/link-manager";
import { findAllIntegrationsByRepo } from "../services/task-service";

type IssueCommentCreatedPayload = {
  action: string;
  issue: {
    number: number;
  };
  comment: {
    id: number;
    body: string;
    html_url: string;
    user: GitHubWebhookSender;
    created_at: string;
  };
  installation?: { id: number };
  repository: {
    id: number;
    owner: { login: string };
    name: string;
  };
};

export async function handleIssueCommentCreated(
  payload: IssueCommentCreatedPayload,
) {
  const { issue, comment } = payload;

  if (payload.action !== "created") {
    return;
  }

  const username = comment.user?.login ?? "";
  if (username.endsWith("[bot]")) {
    return;
  }

  const integrations = await findAllIntegrationsByRepo(payload);

  for (const integration of integrations) {
    const existingLink = await findExternalLink(
      integration.id,
      "issue",
      issue.number.toString(),
    );

    if (!existingLink) {
      continue;
    }

    await withIntegrationLink(
      existingLink,
      integration,
      async (db, _afterCommit, existingLink) => {
        await assertAssetsAvailable(db, existingLink.taskId, [
          ...extractAssetIds(comment.body),
        ]);
        await db
          .insert(activityTable)
          .values({
            taskId: existingLink.taskId,
            type: "comment",
            content: comment.body,
            externalUserName: comment.user?.login ?? "Unknown",
            externalUserAvatar: comment.user?.avatar_url ?? null,
            externalSource: "github",
            externalUrl: comment.html_url,
          })
          .onConflictDoNothing({
            target: [
              activityTable.taskId,
              activityTable.externalSource,
              activityTable.externalUrl,
            ],
          });

        return;
      },
    );
  }
}
