import { and, eq, sql } from "drizzle-orm";
import db from "../../database";
import { integrationTable } from "../../database/schema";
import { safeOutboundError } from "../../utils/outbound-request";
import { postToGenericWebhook } from "./client";
import type { GenericWebhookConfig } from "./config";

export type WebhookTarget = {
  integrationId: string;
  config: GenericWebhookConfig;
};

type Attempt = { eventName: string; taskId: string; projectId: string };

async function recordAttempt(
  { integrationId, config }: WebhookTarget,
  attempt: Attempt,
  failure?: string,
) {
  const now = new Date().toISOString();
  const result = {
    lastAttempt: { ...attempt, webhookUrl: "configured destination" },
    ...(failure
      ? { lastFailureAt: now, lastFailureMessage: failure }
      : { lastSuccessAt: now }),
  };

  // Merge into the live row so concurrent deliveries count once each and an
  // old response cannot overwrite a replacement destination or its settings.
  const stored = sql`${integrationTable.config}::jsonb`;
  const previous = sql`coalesce(${stored}->'health', '{}'::jsonb)`;
  const health = failure
    ? sql`${previous} || jsonb_build_object('failureCount',coalesce((${previous}->>'failureCount')::int,0)+1)`
    : sql`${previous} - 'lastFailureMessage'`;
  try {
    await db
      .update(integrationTable)
      .set({
        config: sql`jsonb_set(${stored},'{health}',(${health}) || ${JSON.stringify(result)}::jsonb)::text`,
      })
      .where(
        and(
          eq(integrationTable.id, integrationId),
          eq(integrationTable.projectId, attempt.projectId),
          eq(integrationTable.type, "generic-webhook"),
          sql`${stored}->>'webhookUrl' = ${config.webhookUrl}`,
          sql`${stored}->>'secret' is not distinct from ${config.secret ?? null}`,
        ),
      );
  } catch {
    console.error("Webhook health update failed", { integrationId });
  }
}

export async function deliverWebhookEvent(
  target: WebhookTarget,
  eventName: string,
  taskId: string,
  projectId: string,
  payload: Record<string, unknown>,
): Promise<boolean> {
  const { webhookUrl, secret } = target.config;
  const attempt = { eventName, taskId, projectId };
  try {
    await postToGenericWebhook(webhookUrl, payload, secret);
  } catch (error) {
    const failure = safeOutboundError(error);
    await recordAttempt(target, attempt, failure);
    console.error("postToGenericWebhook failed", {
      ...attempt,
      error: failure,
    });
    return false;
  }
  await recordAttempt(target, attempt);
  return true;
}
