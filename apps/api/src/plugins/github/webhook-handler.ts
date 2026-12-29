import type { App } from "octokit";
import { getSavedGithubApp } from "../../instance-github/get-saved-github-app";
import { getEnvironmentApp, getGithubApp } from "./utils/github-app";
import { handleIssueStateChanged } from "./webhooks/issue-state-changed";
import { handleIssueCommentCreated } from "./webhooks/issue-comment-created";
import { handleIssueEdited } from "./webhooks/issue-edited";
import { handleIssueLabeled } from "./webhooks/issue-labeled";
import { handleIssueOpened } from "./webhooks/issue-opened";
import { handleLabelCreated } from "./webhooks/label-created";
import { handlePullRequestClosed } from "./webhooks/pull-request-closed";
import { handlePullRequestOpened } from "./webhooks/pull-request-opened";
import { handlePush } from "./webhooks/push";

export async function handleGitHubWebhook(
  body: string,
  signature: string,
  eventName: string,
  deliveryId: string,
): Promise<{ success: boolean; error?: string }> {
  // Reads past the cache, so a removed App stops being trusted at once.
  await getSavedGithubApp({ fresh: true });
  const githubApp = await getGithubApp();

  if (!githubApp) {
    console.error("[GitHub Webhook] GitHub App not configured");
    return { success: false, error: "GitHub integration not configured" };
  }

  registerWebhookHandlers(githubApp);
  try {
    await githubApp.webhooks.verifyAndReceive({
      id: deliveryId,
      name: eventName as
        | "issues"
        | "pull_request"
        | "push"
        | "label"
        | "issue_comment",
      signature,
      payload: body,
    });

    return { success: true };
  } catch {
    // Octokit attaches the full delivery and signature to errors.
    console.error("[GitHub Webhook] Verification or processing failed");
    return {
      success: false,
      error: "Webhook verification or processing failed",
    };
  }
}

const registered = new WeakSet<App>();

// An administrator can create or replace the App at any time.
function registerWebhookHandlers(githubApp: App) {
  if (registered.has(githubApp)) return;
  registered.add(githubApp);

  const { webhooks } = githubApp;
  webhooks.on("issues.opened", ({ payload }) => handleIssueOpened(payload));
  webhooks.on(["issues.closed", "issues.reopened"], ({ payload }) =>
    handleIssueStateChanged(payload),
  );
  webhooks.on(["issues.labeled", "issues.unlabeled"], ({ payload }) =>
    handleIssueLabeled(payload),
  );
  webhooks.on("issues.edited", ({ payload }) => handleIssueEdited(payload));
  webhooks.on("push", ({ payload }) => handlePush(payload));
  webhooks.on(["pull_request.opened", "pull_request.reopened"], ({ payload }) =>
    handlePullRequestOpened(payload),
  );
  webhooks.on("pull_request.closed", ({ payload }) =>
    handlePullRequestClosed(payload),
  );
  webhooks.on("label.created", ({ payload }) => handleLabelCreated(payload));
  webhooks.on("issue_comment.created", ({ payload }) =>
    handleIssueCommentCreated(payload),
  );
}

/** Reports a broken environment setup at startup instead of on first use. */
export function setupEnvironmentWebhooks() {
  const githubApp = getEnvironmentApp();
  if (githubApp) registerWebhookHandlers(githubApp);
}
