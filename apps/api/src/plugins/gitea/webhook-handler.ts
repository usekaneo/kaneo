import { eq } from "drizzle-orm";
import db from "../../database";
import { integrationTable } from "../../database/schema";
import type { GiteaConfig } from "./config";
import { verifyGiteaSignature } from "./utils/verify-signature";
import { handleGiteaIssueStateChanged } from "./webhooks/issue-state-changed";
import { handleGiteaIssueCommentCreated } from "./webhooks/issue-comment-created";
import { handleGiteaIssueEdited } from "./webhooks/issue-edited";
import { handleGiteaIssueLabeled } from "./webhooks/issue-labeled";
import { handleGiteaIssueOpened } from "./webhooks/issue-opened";
import { handleGiteaLabelCreated } from "./webhooks/label-created";
import { handleGiteaPullRequestClosed } from "./webhooks/pull-request-closed";
import { handleGiteaPullRequestOpened } from "./webhooks/pull-request-opened";
import { handleGiteaPush } from "./webhooks/push";

type GiteaPushPayload = Parameters<typeof handleGiteaPush>[0];
type GiteaPullRequestPayload = Parameters<
  typeof handleGiteaPullRequestOpened
>[0];
type GiteaPullRequestClosedPayload = Parameters<
  typeof handleGiteaPullRequestClosed
>[0];
type GiteaIssuePayload = Parameters<typeof handleGiteaIssueOpened>[0];
type GiteaIssueCommentPayload = Parameters<
  typeof handleGiteaIssueCommentCreated
>[0];
type GiteaLabelPayload = Parameters<typeof handleGiteaLabelCreated>[0];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function hasRepository(value: Record<string, unknown>) {
  return isRecord(value.repository);
}

function isPushPayload(
  payload: Record<string, unknown>,
): payload is GiteaPushPayload {
  return typeof payload.ref === "string" && hasRepository(payload);
}

function isPullRequestPayload(
  payload: Record<string, unknown>,
): payload is GiteaPullRequestPayload {
  return hasRepository(payload) && isRecord(payload.pull_request);
}

function isIssuePayload(
  payload: Record<string, unknown>,
): payload is GiteaIssuePayload {
  return hasRepository(payload) && isRecord(payload.issue);
}

function isIssueCommentPayload(
  payload: Record<string, unknown>,
): payload is GiteaIssueCommentPayload {
  return (
    hasRepository(payload) &&
    isRecord(payload.issue) &&
    isRecord(payload.comment)
  );
}

function isLabelPayload(
  payload: Record<string, unknown>,
): payload is GiteaLabelPayload {
  return hasRepository(payload);
}

export async function handleGiteaWebhookRequest(
  integrationId: string,
  rawBody: string,
  signatureHeader: string | undefined,
  eventHeader: string | undefined,
): Promise<{ success: boolean; error?: string; status?: 400 | 500 }> {
  const integration = await db.query.integrationTable.findFirst({
    where: eq(integrationTable.id, integrationId),
  });

  if (integration?.type !== "gitea") {
    return { success: false, error: "Gitea integration not found" };
  }

  let config: GiteaConfig;
  try {
    config = JSON.parse(integration.config) as GiteaConfig;
  } catch {
    return { success: false, error: "Invalid integration config" };
  }

  const secret = config.webhookSecret;
  if (!secret) {
    return { success: false, error: "Webhook secret not configured" };
  }

  if (!verifyGiteaSignature(rawBody, secret, signatureHeader)) {
    return { success: false, error: "Invalid webhook signature" };
  }

  const event = eventHeader || undefined;

  if (!event) {
    return { success: false, error: "Missing event name" };
  }

  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(rawBody) as Record<string, unknown>;
  } catch {
    return { success: false, error: "Invalid JSON payload" };
  }

  try {
    await dispatchGiteaEvent(event, payload, integration.id);
    return { success: true };
  } catch {
    console.error("[Gitea Webhook] Handler failed", { integrationId });
    return { success: false, error: "Webhook handler failed", status: 500 };
  }
}

async function dispatchGiteaEvent(
  event: string,
  payload: Record<string, unknown>,
  integrationId: string,
) {
  switch (event) {
    case "push":
      if (isPushPayload(payload)) {
        await handleGiteaPush(payload, integrationId);
      }
      return;
    case "pull_request": {
      const action = payload.action as string | undefined;
      if (
        action === "opened" ||
        action === "reopened" ||
        action === "ready_for_review"
      ) {
        if (isPullRequestPayload(payload)) {
          await handleGiteaPullRequestOpened(payload, integrationId);
        }
      } else if (action === "closed" && isPullRequestPayload(payload)) {
        await handleGiteaPullRequestClosed(
          payload as unknown as GiteaPullRequestClosedPayload,
          integrationId,
        );
      }
      return;
    }
    case "issues": {
      if (!isIssuePayload(payload)) return;
      switch (payload.action) {
        case "opened":
        case "created":
          await handleGiteaIssueOpened(payload, integrationId);
          return;
        case "closed":
        case "reopened":
          await handleGiteaIssueStateChanged(payload, integrationId);
          return;
        case "edited":
          await handleGiteaIssueEdited(payload, integrationId);
          return;
        case "labeled":
        case "unlabeled":
        case "label_updated":
          await handleGiteaIssueLabeled(payload, integrationId);
          return;
        default:
          return;
      }
    }
    case "issue_comment": {
      const action = payload.action as string | undefined;
      if (action === "created" && isIssueCommentPayload(payload)) {
        await handleGiteaIssueCommentCreated(payload, integrationId);
      }
      return;
    }
    case "issue_label": {
      if (isLabelPayload(payload)) {
        await handleGiteaLabelCreated(payload, integrationId);
      }
      return;
    }
  }
}
